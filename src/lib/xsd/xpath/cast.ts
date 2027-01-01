import { BUILTIN_BASES, primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import {
  isValidBuiltinType,
  normalizeSpace,
  whiteSpaceOf,
} from "@lib/xsd/utils/builtinTypeCheck.js";
import { parseDuration } from "@lib/xsd/utils/compareValues.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";
import { XPathError } from "@lib/xsd/xpath/error.js";
import { AtomicValue, UNTYPED, fail } from "@lib/xsd/xpath/item.js";
import { convertMoment, durationText, isDateOrTime } from "@lib/xsd/xpath/moments.js";
import { StaticContext, XML_NAMESPACE } from "@lib/xsd/xpath/names.js";
import {
  canonicalDecimal,
  canonicalDouble,
  decimalOf,
  numberText,
  roundDecimal,
  shortestFloat,
} from "@lib/xsd/xpath/numbers.js";

/** Whether a built-in type is another one, or derives from it. */
export const derivesFrom = (type: string, ancestor: string): boolean => {
  if (type === ancestor) return true;
  if (type === "xs:anyType") return false;
  const base = type === "xs:untyped" ? "xs:anyType" : BUILTIN_BASES[type];
  return derivesFrom(base ?? "xs:anyAtomicType", ancestor);
};

/** The numeric types, each after the ones that are promoted to it. */
export const NUMERIC_TYPES = ["xs:decimal", "xs:float", "xs:double"];

export const isNumeric = ({ type }: AtomicValue): boolean =>
  NUMERIC_TYPES.includes(primitiveOf(type));

const isText = ({ type }: AtomicValue): boolean =>
  type === UNTYPED || primitiveOf(type) === "xs:string";

const isTrue = (text: string): boolean => text === "true" || text === "1";

/** The value of a number. An xs:float is rounded to what that type can hold. */
export const numberOf = ({ type, text }: AtomicValue): number =>
  type === "xs:float" ? Math.fround(parseNumericValue(text)) : parseNumericValue(text);

/** The value as an xs:string (Functions and Operators, 17.1.2). */
export const textOf = (value: AtomicValue): string => {
  const { type, text } = value;
  const primitive = primitiveOf(type);
  if (isDateOrTime(primitive)) return convertMoment(text, primitive);
  switch (primitive) {
    case "xs:decimal":
      return canonicalDecimal(text);
    case "xs:double":
      return canonicalDouble(numberOf(value));
    case "xs:float":
      return canonicalDouble(shortestFloat(numberOf(value)));
    case "xs:boolean":
      return String(isTrue(text));
    case "xs:duration":
      return durationText(parseDuration(text), type);
    case "xs:hexBinary":
      return text.toUpperCase();
    case "xs:base64Binary":
      return text.replace(/ /g, "");
    default:
      return text;
  }
};

const toNumber = (value: AtomicValue, type: string): string | undefined => {
  const isBoolean = primitiveOf(value.type) === "xs:boolean";
  if (!isBoolean && !isNumeric(value)) return undefined;
  const number = isBoolean ? Number(isTrue(value.text)) : numberOf(value);
  if (type === "xs:double") return numberText(number);
  if (type === "xs:float") return numberText(Math.fround(number));
  if (!Number.isFinite(number)) return undefined;
  const isDecimal = primitiveOf(value.type) === "xs:decimal";
  const decimal = isDecimal ? canonicalDecimal(value.text) : decimalOf(number);
  if (!derivesFrom(type, "xs:integer")) return decimal;
  // Towards zero
  return roundDecimal(decimal.startsWith("-") ? "ceiling" : "floor", decimal);
};

const toBoolean = (value: AtomicValue): string | undefined => {
  if (!isNumeric(value)) return undefined;
  const number = numberOf(value);
  return String(number !== 0 && !Number.isNaN(number));
};

/** A dateTime has every part, and a date all but the time. */
const toMoment = ({ text }: AtomicValue, from: string, to: string): string | undefined =>
  from === "xs:dateTime" || (from === "xs:date" && to !== "xs:time")
    ? convertMoment(text, from, to)
    : undefined;

const toDuration = ({ text }: AtomicValue, type: string): string => {
  const { months, seconds } = parseDuration(text);
  return durationText(
    {
      months: type === "xs:dayTimeDuration" ? 0 : months,
      seconds: type === "xs:yearMonthDuration" ? 0 : seconds,
    },
    type,
  );
};

const hexToBase64 = (text: string): string =>
  btoa(text.replace(/../g, (octet) => String.fromCharCode(parseInt(octet, 16))));

const base64ToHex = (text: string): string =>
  Array.from(atob(text.replace(/ /g, "")), (char) =>
    char.charCodeAt(0).toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();

/** What to read as a value of the type; undefined when no value of the one type is one of the other (17.1). */
const convert = (value: AtomicValue, type: string): string | undefined => {
  const [from, to] = [primitiveOf(value.type), primitiveOf(type)];
  if (to === "xs:string") return textOf(value);
  if (NUMERIC_TYPES.includes(to) && !isText(value)) return toNumber(value, type);
  if (from === to) return to === "xs:duration" ? toDuration(value, type) : textOf(value);
  // The prefix of a name needs the expression, see `nameOf`
  if (to === "xs:QName" || to === "xs:NOTATION") return undefined;
  if (isText(value)) return value.text;
  if (to === "xs:boolean") return toBoolean(value);
  if (isDateOrTime(to)) return toMoment(value, from, to);
  if (from === "xs:hexBinary" && to === "xs:base64Binary") return hexToBase64(value.text);
  if (from === "xs:base64Binary" && to === "xs:hexBinary") return base64ToHex(value.text);
  return undefined;
};

export const castTo = (value: AtomicValue, type: string): AtomicValue => {
  if (type === UNTYPED) return { type, text: textOf(value) };
  const converted = convert(value, type);
  if (converted === undefined) return fail(`An ${value.type} cannot become an ${type}`);
  const text = normalizeSpace(converted, whiteSpaceOf(type));
  return isValidBuiltinType(text, type, "1.1")
    ? { ...value, type, text }
    : fail(`"${text}" is not a valid ${type}`);
};

/** Whether a cast gives a value and not an error. */
export const canCast = (value: AtomicValue, type: string, cast = castTo): boolean => {
  try {
    cast(value, type);
    return true;
  } catch (error) {
    if (error instanceof XPathError) return false;
    throw error;
  }
};

/** The name that a text stands for. A prefix is empty for the default namespace. */
export const nameOf = (written: string, namespaceOf: StaticContext["namespaceOf"]): AtomicValue => {
  const text = normalizeSpace(written, "collapse");
  if (!isValidBuiltinType(text, "xs:QName", "1.1")) fail(`"${text}" is not a valid xs:QName`);
  const [, prefix = ""] = text.split(":").reverse();
  const namespace = prefix === "xml" ? XML_NAMESPACE : namespaceOf(prefix);
  if (prefix && !namespace) fail(`The prefix ${prefix} is not declared`);
  return { type: "xs:QName", text, namespace: namespace ?? "" };
};
