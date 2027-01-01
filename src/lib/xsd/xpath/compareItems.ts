import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import { compareValues } from "@lib/xsd/utils/compareValues.js";
import { NUMERIC_TYPES, castTo, isNumeric, numberOf, textOf } from "@lib/xsd/xpath/cast.js";
import { AtomicValue, UNTYPED, atMostOne, fail, stringValue } from "@lib/xsd/xpath/item.js";
import { isDateOrTime, withZone } from "@lib/xsd/xpath/moments.js";

const VALUE_COMPARISONS = {
  eq: (order?: number) => order === 0,
  ne: (order?: number) => order !== 0,
  lt: (order = NaN) => order < 0,
  le: (order = NaN) => order <= 0,
  gt: (order = NaN) => order > 0,
  ge: (order = NaN) => order >= 0,
};

export type ValueComparison = keyof typeof VALUE_COMPARISONS;

export const GENERAL_COMPARISONS = {
  "=": "eq",
  "!=": "ne",
  "<": "lt",
  "<=": "le",
  ">": "gt",
  ">=": "ge",
} as const satisfies Record<string, ValueComparison>;

export const isValueComparison = (operator: string): operator is ValueComparison =>
  operator in VALUE_COMPARISONS;

export const isGeneralComparison = (
  operator: string,
): operator is keyof typeof GENERAL_COMPARISONS => operator in GENERAL_COMPARISONS;

/** The types whose values have an order. Of the durations only the two derived types have one. */
const ORDERED = new Set([
  ...NUMERIC_TYPES,
  ...["xs:string", "xs:boolean", "xs:date", "xs:time", "xs:dateTime"],
  ...["xs:yearMonthDuration", "xs:dayTimeDuration"],
]);

const isString = ({ type }: AtomicValue): boolean =>
  [UNTYPED, "xs:string", "xs:anyURI"].includes(primitiveOf(type));

/** The type in which two values can be compared; undefined when there is none (XPath 2.0, B.2). */
const commonType = (a: AtomicValue, b: AtomicValue): string | undefined => {
  const [first, second] = [primitiveOf(a.type), primitiveOf(b.type)];
  if (isNumeric(a) && isNumeric(b))
    return NUMERIC_TYPES[Math.max(NUMERIC_TYPES.indexOf(first), NUMERIC_TYPES.indexOf(second))];
  if (isString(a) && isString(b)) return "xs:string";
  return first === second ? first : undefined;
};

/** By code point: JavaScript compares the halves of a surrogate pair. */
const compareText = (a: string, b: string): number => {
  if (a === b) return 0;
  const [first, second] = [Array.from(a), Array.from(b)];
  const at = first.findIndex((char, i) => char !== second[i]);
  if (at === -1) return -1;
  return at < second.length && first[at].codePointAt(0)! < second[at].codePointAt(0)! ? -1 : 1;
};

/** Undefined when the values are different and have no order. */
const orderOf = (
  a: AtomicValue,
  b: AtomicValue,
  type: string,
  implicitZone: number,
): number | undefined => {
  if (type === "xs:string" || type === "xs:boolean") return compareText(textOf(a), textOf(b));
  if (type === "xs:double" || type === "xs:float") {
    // NaN is not even equal to itself
    if (Number.isNaN(numberOf(a)) || Number.isNaN(numberOf(b))) return undefined;
    return compareValues(castTo(a, type).text, castTo(b, type).text, type, "1.1");
  }
  if (a.namespace !== b.namespace) return undefined;
  const [first, second] = [a, b].map(({ text }) =>
    isDateOrTime(type) ? withZone(text, implicitZone) : text,
  );
  return compareValues(first, second, type, "1.1");
};

/** Compares two values by `eq`, `lt` and so on. A value without a type is a string here. */
export const compare = (
  comparison: ValueComparison,
  a: AtomicValue,
  b: AtomicValue,
  implicitZone: number,
): boolean => {
  const type = commonType(a, b);
  const hasOrder = type && (ORDERED.has(type) || (a.type === b.type && ORDERED.has(a.type)));
  if (!type || (!hasOrder && comparison !== "eq" && comparison !== "ne"))
    return fail(`An ${a.type} and an ${b.type} cannot be compared by ${comparison}`);
  return VALUE_COMPARISONS[comparison](orderOf(a, b, type, implicitZone));
};

/** `a eq b`: undefined when one of them is empty (XPath 2.0, 3.5.1). */
export const compareSingle = (
  comparison: ValueComparison,
  left: AtomicValue[],
  right: AtomicValue[],
  implicitZone: number,
): boolean | undefined => {
  const [a, b] = [atMostOne(left), atMostOne(right)];
  return a && b && compare(comparison, a, b, implicitZone);
};

/** A value without a type takes that of the value next to it (XPath 2.0, 3.5.2). */
const typedLike = (value: AtomicValue, other: AtomicValue): AtomicValue => {
  if (value.type !== UNTYPED) return value;
  if (isNumeric(other)) return castTo(value, "xs:double");
  if (isString(other)) return stringValue(value.text);
  const primitive = primitiveOf(other.type);
  return castTo(value, primitive === "xs:duration" ? other.type : primitive);
};

/** `a = b`: whether it holds for any value of the one and any of the other. */
export const compareAny = (
  comparison: ValueComparison,
  left: AtomicValue[],
  right: AtomicValue[],
  implicitZone: number,
): boolean =>
  left.some((a) =>
    right.some((b) => compare(comparison, typedLike(a, b), typedLike(b, a), implicitZone)),
  );

/** A key that equal values share. Different ones may share it too, so `compare` decides. */
const groupOf = (value: AtomicValue): string => {
  if (isNumeric(value)) return `number ${Math.fround(numberOf(value))}`;
  return isString(value) ? `string ${value.text}` : primitiveOf(value.type);
};

const isNaNValue = (value: AtomicValue): boolean =>
  isNumeric(value) && Number.isNaN(numberOf(value));

/** Without the values that equal an earlier one. Here NaN does equal itself (Functions and Operators, 15.1.6). */
export const distinct = (values: AtomicValue[], implicitZone: number): AtomicValue[] => {
  const groups = new Map<string, AtomicValue[]>();
  return values.filter((value) => {
    const key = groupOf(value);
    const group = groups.get(key) ?? [];
    groups.set(key, group);
    const isKnown = group.some(
      (other) => isNaNValue(value) || compare("eq", value, other, implicitZone),
    );
    if (!isKnown) group.push(value);
    return !isKnown;
  });
};

/** Whether two values are equal. Those that cannot be compared are not. */
export const isEqual = (a: AtomicValue, b: AtomicValue, implicitZone: number): boolean =>
  commonType(a, b) !== undefined && compare("eq", a, b, implicitZone);
