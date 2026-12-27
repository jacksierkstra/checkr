import { XSDFacets } from "@lib/types/xsd.js";
import { patternToRegExp } from "@lib/validator/utils/xsdPattern.js";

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

const YEAR = String.raw`-?\d{4,}`;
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

const calendarDay = (pattern: string): LexicalCheck => {
  const isLexical = temporal(pattern);
  return (value) => isLexical(value) && dayExists(value);
};

// The patterns of the schema for schemas: \i and \c are the name characters of XML 1.0
const NCNAME = String.raw`[\i-[:]][\c-[:]]*`;
const isNmtoken = matches(patternToRegExp(String.raw`\c+`));
const isNcName = matches(patternToRegExp(NCNAME));
const isQName = matches(patternToRegExp(`(${NCNAME}:)?${NCNAME}`));
/** For types that only differ from xs:string in their whitespace. */
const isAnything: LexicalCheck = () => true;
// XSD spec §3.2.4–3.2.5: numeric values plus IEEE 754 specials INF, -INF, NaN
const isFloat = matches(/^(?:-?INF|NaN|[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)$/);

const NUMERIC_TYPES = new Map<string, LexicalCheck>([
  ["xs:integer", integer()],
  ["xs:long", integer("-9223372036854775808", "9223372036854775807")],
  ["xs:int", integer("-2147483648", "2147483647")],
  ["xs:short", integer("-32768", "32767")],
  ["xs:byte", integer("-128", "127")],
  ["xs:unsignedLong", integer("0", "18446744073709551615")],
  ["xs:unsignedInt", integer("0", "4294967295")],
  ["xs:unsignedShort", integer("0", "65535")],
  ["xs:unsignedByte", integer("0", "255")],
  ["xs:nonNegativeInteger", integer("0")],
  ["xs:positiveInteger", integer("1")],
  ["xs:negativeInteger", integer(undefined, "-1")],
  ["xs:nonPositiveInteger", integer(undefined, "0")],
  // XSD spec §3.2.3: optional leading sign, integer and/or fractional part, no scientific notation
  ["xs:decimal", matches(/^[+-]?(\d+\.?\d*|\.\d+)$/)],
  ["xs:float", isFloat],
  ["xs:double", isFloat],
]);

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
  ["xs:date", calendarDay(`${YEAR}-${MONTH}-${DAY}`)],
  ["xs:dateTime", calendarDay(`${YEAR}-${MONTH}-${DAY}T${TIME}`)],
  ["xs:time", temporal(TIME)],
  // XSD spec §3.2.6: must have at least one duration field; T must be followed by time fields
  [
    "xs:duration",
    (value) =>
      /^-?P(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?$/.test(value) &&
      /\d/.test(value) &&
      !value.endsWith("T"),
  ],
  ["xs:gYear", temporal(YEAR)],
  ["xs:gYearMonth", temporal(`${YEAR}-${MONTH}`)],
  ["xs:gMonth", temporal(`--${MONTH}`)],
  ["xs:gDay", temporal(`---${DAY}`)],
  ["xs:gMonthDay", calendarDay(`--${MONTH}-${DAY}`)],
  ["xs:hexBinary", matches(/^([0-9A-Fa-f]{2})*$/)],
  [
    "xs:base64Binary",
    (value) => /^[A-Za-z0-9+/\s]*={0,2}$/.test(value) && value.replace(/\s/g, "").length % 4 === 0,
  ],
  ["xs:anyURI", isAnything],
]);

/** Whether the range and digit facets apply to the given XSD built-in type. */
export function isNumericType(type: string): boolean {
  return NUMERIC_TYPES.has(type);
}

/**
 * Checks whether a string value is valid for the given XSD built-in type. The only lexical rules for
 * built-in types: elements and attributes both use them. Any value fits an unknown type or xs:string.
 * The value must have gone through `normalizeValue`.
 */
export function isValidBuiltinType(value: string, type: string): boolean {
  return BUILTIN_TYPES.get(type)?.(value) ?? true;
}

/** Whether XSD defines a built-in type with this name, which starts with `xs:`. */
export function isBuiltinType(name: string): boolean {
  return BUILTIN_TYPES.has(name) || name in WHITE_SPACE;
}

type WhiteSpace = NonNullable<XSDFacets["whiteSpace"]>;

/** The built-in types that do not collapse whitespace. */
const WHITE_SPACE: Record<string, WhiteSpace> = {
  "xs:anyType": "preserve",
  "xs:anySimpleType": "preserve",
  "xs:string": "preserve",
  "xs:normalizedString": "replace",
};

/** What decides how a value is read; an element and an attribute declaration both have it. */
interface ValueType extends XSDFacets {
  type?: string;
  measuredAs?: string;
  listItemType?: string;
}

function whiteSpaceOf(schema: ValueType): WhiteSpace | undefined {
  if (schema.listItemType) return "collapse";
  if (schema.whiteSpace) return schema.whiteSpace;
  const type = schema.measuredAs ?? schema.type ?? "xs:anyType";
  return WHITE_SPACE[type] ?? (BUILTIN_TYPES.has(type) ? "collapse" : undefined);
}

/** The value with its whitespace normalised by the rule of its type (Datatypes 1.0, 4.3.6). */
export function normalizeValue(raw: string, schema: ValueType): string {
  switch (whiteSpaceOf(schema)) {
    case "preserve":
      return raw;
    case "replace":
      return raw.replace(/[\t\n\r]/g, " ");
    case "collapse":
      return raw.replace(/[ \t\n\r]+/g, " ").replace(/^ | $/g, "");
    default:
      // A named type that was not resolved: its rule is unknown
      return raw.trim();
  }
}

/** Whether a normalised value is in the enumeration, when there is one. */
export function isEnumerated(value: string, schema: ValueType): boolean {
  const { enumeration } = schema;
  if (!enumeration?.length) return true;
  return enumeration.some((allowed) => normalizeValue(allowed, schema) === value);
}
