import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import { parseDuration } from "@lib/xsd/utils/compareValues.js";
import { castTo, derivesFrom, isNumeric, numberOf } from "@lib/xsd/xpath/cast.js";
import { AtomicValue, UNTYPED, fail } from "@lib/xsd/xpath/item.js";
import { addToMoment, durationText, secondsBetween, withZone } from "@lib/xsd/xpath/moments.js";
import { calculateDecimals, decimalOf, numberText } from "@lib/xsd/xpath/numbers.js";

const NUMBER_OPERATORS = {
  "+": (a: number, b: number) => a + b,
  "-": (a: number, b: number) => a - b,
  "*": (a: number, b: number) => a * b,
  div: (a: number, b: number) => a / b,
  idiv: (a: number, b: number) => Math.trunc(a / b),
  mod: (a: number, b: number) => a % b,
};

export type ArithmeticOperator = keyof typeof NUMBER_OPERATORS;

export const isArithmetic = (operator: string): operator is ArithmeticOperator =>
  operator in NUMBER_OPERATORS;

const calculateNumbers = (
  operator: ArithmeticOperator,
  a: AtomicValue,
  b: AtomicValue,
): AtomicValue => {
  const primitives = [a, b].map(({ type }) => primitiveOf(type));
  if (primitives.every((primitive) => primitive === "xs:decimal")) {
    const text = calculateDecimals(operator, a.text, b.text) ?? fail("A division by zero");
    const isWhole = [a, b].every(({ type }) => derivesFrom(type, "xs:integer"));
    const isInteger = operator === "idiv" || (isWhole && operator !== "div");
    return { type: isInteger ? "xs:integer" : "xs:decimal", text };
  }
  const result = NUMBER_OPERATORS[operator](numberOf(a), numberOf(b));
  if (operator === "idiv")
    return Number.isFinite(result)
      ? { type: "xs:integer", text: decimalOf(result) }
      : fail("A division without a whole result");
  const type = primitives.includes("xs:double") ? "xs:double" : "xs:float";
  return { type, text: numberText(type === "xs:float" ? Math.fround(result) : result) };
};

const isMoment = ({ type }: AtomicValue): boolean =>
  ["xs:date", "xs:time", "xs:dateTime"].includes(primitiveOf(type));

/** Whether it is one of the two kinds of duration that can be added up. */
const isDuration = ({ type }: AtomicValue): boolean =>
  type === "xs:yearMonthDuration" || type === "xs:dayTimeDuration";

const scaleDuration = ({ type, text }: AtomicValue, factor: number): AtomicValue => {
  const { months, seconds } = parseDuration(text);
  if (!Number.isFinite(factor)) fail(`An ${type} cannot be multiplied by ${factor}`);
  return {
    type,
    text: durationText({ months: Math.round(months * factor), seconds: seconds * factor }, type),
  };
};

const addDurations = (a: AtomicValue, b: AtomicValue, sign: number): AtomicValue => {
  const [first, second] = [parseDuration(a.text), parseDuration(b.text)];
  const months = first.months + sign * second.months;
  const seconds = first.seconds + sign * second.seconds;
  return { type: a.type, text: durationText({ months, seconds }, a.type) };
};

const divideDurations = (a: AtomicValue, b: AtomicValue): AtomicValue => {
  const [first, second] = [a, b].map(({ text }) => {
    const { months, seconds } = parseDuration(text);
    return months || seconds;
  });
  const ratio = first / second;
  return Number.isFinite(ratio)
    ? { type: "xs:decimal", text: decimalOf(ratio) }
    : fail("A division of durations without a result");
};

const moveMoment = (moment: AtomicValue, duration: AtomicValue, sign: number): AtomicValue => {
  const type = primitiveOf(moment.type);
  const { months, seconds } = parseDuration(duration.text);
  const change = { months: sign * months, seconds: sign * seconds };
  return { type, text: addToMoment(moment.text, type, change) };
};

const timeBetween = (a: AtomicValue, b: AtomicValue, implicitZone: number): AtomicValue => {
  const [first, second] = [a, b].map(({ text }) => withZone(text, implicitZone));
  const seconds = secondsBetween(first, second, primitiveOf(a.type));
  const type = "xs:dayTimeDuration";
  return { type, text: durationText({ months: 0, seconds }, type) };
};

const calculateDurations = (
  operator: ArithmeticOperator,
  a: AtomicValue,
  b: AtomicValue,
): AtomicValue | undefined => {
  if (isNumeric(a) && operator === "*") return calculateDurations(operator, b, a);
  if (!isDuration(a)) return undefined;
  if (isNumeric(b)) {
    if (operator === "*") return scaleDuration(a, numberOf(b));
    return operator === "div" ? scaleDuration(a, 1 / numberOf(b)) : undefined;
  }
  if (a.type !== b.type) return undefined;
  if (operator === "div") return divideDurations(a, b);
  if (operator === "+") return addDurations(a, b, 1);
  return operator === "-" ? addDurations(a, b, -1) : undefined;
};

const calculateMoments = (
  operator: ArithmeticOperator,
  a: AtomicValue,
  b: AtomicValue,
  implicitZone: number,
): AtomicValue | undefined => {
  if (operator === "+" && isMoment(b) && !isMoment(a))
    return calculateMoments(operator, b, a, implicitZone);
  if (!isMoment(a) || (operator !== "+" && operator !== "-")) return undefined;
  if (operator === "-" && primitiveOf(a.type) === primitiveOf(b.type))
    return timeBetween(a, b, implicitZone);
  // A time has no months
  const isAllowed =
    b.type === "xs:dayTimeDuration" ||
    (b.type === "xs:yearMonthDuration" && primitiveOf(a.type) !== "xs:time");
  return isAllowed ? moveMoment(a, b, operator === "+" ? 1 : -1) : undefined;
};

/** XPath 2.0, 3.4 and B.2. */
export const calculate = (
  operator: ArithmeticOperator,
  left: AtomicValue,
  right: AtomicValue,
  implicitZone: number,
): AtomicValue => {
  const [a, b] = [left, right].map((value) =>
    value.type === UNTYPED ? castTo(value, "xs:double") : value,
  );
  if (isNumeric(a) && isNumeric(b)) return calculateNumbers(operator, a, b);
  return (
    calculateDurations(operator, a, b) ??
    calculateMoments(operator, a, b, implicitZone) ??
    fail(`The operator ${operator} has no meaning for an ${a.type} and an ${b.type}`)
  );
};
