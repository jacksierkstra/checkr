import { XsdVersion } from "@lib/types/xsdVersion.js";
import { patternToRegExp } from "@lib/xsd/utils/xsdPattern.js";

type LexicalCheck = (value: string) => boolean;

const matches =
  (pattern: RegExp): LexicalCheck =>
  (value) =>
    pattern.test(value);

const listOf =
  (isItem: LexicalCheck): LexicalCheck =>
  (value) =>
    value.trim().split(/\s+/).every(isItem);

/** An integer within the inclusive bounds. The bounds are strings, so that 64-bit values stay exact. */
const integer = (min?: string, max?: string): LexicalCheck => {
  const low = min === undefined ? undefined : BigInt(min);
  const high = max === undefined ? undefined : BigInt(max);
  return (value) => {
    if (!/^[+-]?\d+$/.test(value)) return false;
    const parsed = BigInt(value);
    return (low === undefined || parsed >= low) && (high === undefined || parsed <= high);
  };
};

/** There is no year 0000, and only a year of four digits may start with a zero (Datatypes 1.0, 3.2.7.1). */
const YEAR_OF_10 = String.raw`-?(?:[1-9]\d{3,}|0(?!000)\d{3})`;
/** In XSD 1.1 the year 0000 is 1 BCE, and -0001 is 2 BCE (Datatypes 1.1, 3.3.7.2 and I.3). */
const YEAR_OF_11 = String.raw`-?(?:[1-9]\d{3,}|0\d{3})`;
const MONTH = "(?:0[1-9]|1[0-2])";
const DAY = String.raw`(?:0[1-9]|[12]\d|3[01])`;
const TIME = String.raw`(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?|24:00:00(?:\.0+)?)`;
const TIMEZONE = String.raw`(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)?`;

const temporal = (pattern: string): LexicalCheck => matches(new RegExp(`^${pattern}${TIMEZONE}$`));

/** Whether the day in a value that starts with `YYYY-MM-DD` or `--MM-DD` exists in its month. */
const dayExists: LexicalCheck = (value) => {
  const [, year, month, day] = /^-?(\d{4,}|-)-(\d{2})-(\d{2})/.exec(value) ?? [];
  // Leap years repeat every 400 years, and 10000 is a multiple of 400: four digits are enough.
  const cycleYear = year === "-" ? 0 : Number(year.slice(-4)) % 400;
  const daysInMonth = new Date(Date.UTC(2000 + cycleYear, Number(month), 0)).getUTCDate();
  return Number(day) <= daysInMonth;
};

/** Whether a value of a date or time type says in which timezone it is. */
export const hasTimezone = matches(/(?:Z|[+-]\d\d:\d\d)$/);

const calendarDay = (pattern: string): LexicalCheck => {
  const isLexical = temporal(pattern);
  return (value) => isLexical(value) && dayExists(value);
};

// The patterns of the schema for schemas: \i and \c are the name characters of XML 1.0
const NCNAME = String.raw`[\i-[:]][\c-[:]]*`;
const isNmtoken = matches(patternToRegExp(String.raw`\c+`));
const isNcName = matches(patternToRegExp(NCNAME));
const hasQNameForm = matches(patternToRegExp(`(${NCNAME}:)?${NCNAME}`));
/** The prefix xmlns stands for no namespace that a document can use. */
const isQName: LexicalCheck = (value) => hasQNameForm(value) && !value.startsWith("xmlns:");
/** The bits that the padding leaves over are zero (RFC 2045, 6.8). */
const isBase64 = matches(
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$/,
);

/**
 * A reference by RFC 2396. Characters that do not belong in one are accepted, because they count as escaped (XLink 1.0, 5.4).
 * What is left are a % that escapes nothing, a colon without a scheme before it or anything after it, and a // without a host.
 */
const isUriReference: LexicalCheck = (value) =>
  !/%(?![0-9A-Fa-f]{2})/.test(value) &&
  !/^\/\/(?:[/?#]|$)/.test(value) &&
  (/^[^:/?#]*(?:[/?#]|$)/.test(value) || /^[A-Za-z][A-Za-z0-9+.-]*:[^#]/.test(value));

/** For types that only differ from xs:string in their whitespace. */
const isAnything: LexicalCheck = () => true;
// XSD spec §3.2.4–3.2.5: numeric values plus IEEE 754 specials INF, -INF, NaN
const isFloat = matches(/^(?:-?INF|NaN|[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)$/);

/** The lowest and highest value of the integer types. */
export const INTEGER_BOUNDS = new Map<string, [min?: string, max?: string]>([
  ["xs:integer", []],
  ["xs:long", ["-9223372036854775808", "9223372036854775807"]],
  ["xs:int", ["-2147483648", "2147483647"]],
  ["xs:short", ["-32768", "32767"]],
  ["xs:byte", ["-128", "127"]],
  ["xs:unsignedLong", ["0", "18446744073709551615"]],
  ["xs:unsignedInt", ["0", "4294967295"]],
  ["xs:unsignedShort", ["0", "65535"]],
  ["xs:unsignedByte", ["0", "255"]],
  ["xs:nonNegativeInteger", ["0"]],
  ["xs:positiveInteger", ["1"]],
  ["xs:negativeInteger", [undefined, "-1"]],
  ["xs:nonPositiveInteger", [undefined, "0"]],
]);

const NUMERIC_TYPES = new Map<string, LexicalCheck>([
  ...[...INTEGER_BOUNDS].map(([name, bounds]) => [name, integer(...bounds)] as const),
  // XSD spec §3.2.3: optional leading sign, integer and/or fractional part, no scientific notation
  ["xs:decimal", matches(/^[+-]?(\d+\.?\d*|\.\d+)$/)],
  ["xs:float", isFloat],
  ["xs:double", isFloat],
]);

/** The types with a year in their values. */
const typesWithYear = (year: string): [string, LexicalCheck][] => [
  ["xs:date", calendarDay(`${year}-${MONTH}-${DAY}`)],
  ["xs:dateTime", calendarDay(`${year}-${MONTH}-${DAY}T${TIME}`)],
  ["xs:gYear", temporal(year)],
  ["xs:gYearMonth", temporal(`${year}-${MONTH}`)],
];

// XSD spec §3.2.6: must have at least one duration field; T must be followed by time fields
const isDuration: LexicalCheck = (value) =>
  /^-?P(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?$/.test(value) &&
  /\d/.test(value) &&
  !value.endsWith("T");

const BUILTIN_TYPES = new Map<string, LexicalCheck>([
  ...NUMERIC_TYPES,
  ["xs:normalizedString", isAnything],
  ["xs:token", isAnything],
  ["xs:NMTOKEN", isNmtoken],
  ["xs:NMTOKENS", listOf(isNmtoken)],
  ["xs:NCName", isNcName],
  ["xs:ID", isNcName],
  ["xs:IDREF", isNcName],
  ["xs:ENTITY", isNcName],
  ["xs:IDREFS", listOf(isNcName)],
  ["xs:ENTITIES", listOf(isNcName)],
  ["xs:QName", isQName],
  ["xs:NOTATION", isQName],
  ["xs:Name", matches(patternToRegExp(String.raw`\i\c*`))],
  ["xs:language", matches(/^[a-zA-Z]{1,8}(-[a-zA-Z0-9]{1,8})*$/)],
  ["xs:boolean", matches(/^(?:true|false|1|0)$/)],
  ...typesWithYear(YEAR_OF_10),
  ["xs:time", temporal(TIME)],
  ["xs:duration", isDuration],
  ["xs:gMonth", temporal(`--${MONTH}`)],
  ["xs:gDay", temporal(`---${DAY}`)],
  ["xs:gMonthDay", calendarDay(`--${MONTH}-${DAY}`)],
  ["xs:hexBinary", matches(/^([0-9A-Fa-f]{2})*$/)],
  ["xs:base64Binary", (value) => isBase64(value.replace(/ /g, ""))],
  ["xs:anyURI", isUriReference],
]);

const TYPES_WITH_YEAR_OF_11 = new Map(typesWithYear(YEAR_OF_11));
const isDateTimeOf11 = TYPES_WITH_YEAR_OF_11.get("xs:dateTime")!;
// Datatypes 1.1, 3.3.4.2 and 3.3.5.2: INF may have a plus
const isFloatOf11: LexicalCheck = (value) => value === "+INF" || isFloat(value);

/** The types that are new in XSD 1.1, or that have other values there. */
const BUILTIN_TYPES_OF_11 = new Map<string, LexicalCheck>([
  ...BUILTIN_TYPES,
  ...TYPES_WITH_YEAR_OF_11,
  ["xs:float", isFloatOf11],
  ["xs:double", isFloatOf11],
  ["xs:anyURI", isAnything], // Datatypes 1.1, 3.3.17.2
  // Datatypes 1.1, 3.4.26 to 3.4.28
  ["xs:yearMonthDuration", (value) => isDuration(value) && !/[DT]/.test(value)],
  ["xs:dayTimeDuration", (value) => isDuration(value) && !/^[^T]*[YM]/.test(value)],
  ["xs:dateTimeStamp", (value) => isDateTimeOf11(value) && hasTimezone(value)],
]);

/**
 * Checks whether a string value is valid for the given XSD built-in type. The only lexical rules for
 * built-in types: elements and attributes both use them. Any value fits an unknown type or xs:string.
 * The value must have gone through `normalizeSpace`.
 */
export function isValidBuiltinType(
  value: string,
  type: string,
  version: XsdVersion = "1.0",
): boolean {
  const types = version === "1.1" ? BUILTIN_TYPES_OF_11 : BUILTIN_TYPES;
  return types.get(type)?.(value) ?? true;
}

export type WhiteSpace = "preserve" | "replace" | "collapse";

/** The built-in types that do not collapse whitespace. */
const WHITE_SPACE: Record<string, WhiteSpace> = {
  "xs:anyType": "preserve",
  "xs:anySimpleType": "preserve",
  "xs:anyAtomicType": "preserve",
  "xs:string": "preserve",
  "xs:normalizedString": "replace",
};

/** The whitespace rule of a built-in type. */
export const whiteSpaceOf = (type: string): WhiteSpace => WHITE_SPACE[type] ?? "collapse";

/** The value with its whitespace normalised by a rule (Datatypes 1.0, 4.3.6). */
export const normalizeSpace = (raw: string, rule: WhiteSpace): string => {
  if (rule === "preserve") return raw;
  if (rule === "replace") return raw.replace(/[\t\n\r]/g, " ");
  return raw.replace(/[ \t\n\r]+/g, " ").replace(/^ | $/g, "");
};
