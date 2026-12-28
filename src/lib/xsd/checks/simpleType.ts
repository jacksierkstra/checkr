import { BUILTIN_BASES } from "@lib/xsd/utils/builtinBase.js";
import {
  INTEGER_BOUNDS,
  isValidBuiltinType,
  normalizeValue,
  whiteSpaceOf,
} from "@lib/xsd/utils/builtinTypeCheck.js";
import { compareValues } from "@lib/xsd/utils/compareValues.js";
import { valueLength } from "@lib/xsd/utils/valueLength.js";
import { patternToRegExp } from "@lib/xsd/utils/xsdPattern.js";

export interface Facet {
  value: string;
  fixed: boolean;
}

/** A simple type with all that it inherits. */
export interface SimpleType {
  variety: "atomic" | "list" | "union";
  /** The nearest built-in type, and the primitive type that it derives from. For a list these stand for its length. */
  builtin: string;
  primitive: string;
  /** The facets of which a type has one, by name. */
  facets: Map<string, Facet>;
  enumeration?: string[];
  /** The patterns of each derivation step: a value fits one of each. */
  patterns: string[][];
  /** The item type of a list or the member types of a union; undefined for one that is not known. */
  parts: (SimpleType | undefined)[];
}

const BUILTIN_LISTS = new Map([
  ["xs:NMTOKENS", "xs:NMTOKEN"],
  ["xs:IDREFS", "xs:IDREF"],
  ["xs:ENTITIES", "xs:ENTITY"],
]);

const primitiveOf = (type: string): string => {
  const base = BUILTIN_BASES[type];
  return base && base !== "xs:anyType" ? primitiveOf(base) : type;
};

const facet = (value: string, fixed = false): Facet => ({ value, fixed });

export const listOf = (item: SimpleType | undefined): SimpleType => ({
  variety: "list",
  builtin: "xs:NMTOKENS",
  primitive: "xs:NMTOKENS",
  facets: new Map([["whiteSpace", facet("collapse", true)]]),
  patterns: [],
  parts: [item],
});

export const unionOf = (members: (SimpleType | undefined)[]): SimpleType => ({
  variety: "union",
  builtin: "xs:anySimpleType",
  primitive: "xs:anySimpleType",
  facets: new Map(),
  patterns: [],
  parts: members,
});

export const builtinType = (name: string): SimpleType => {
  const item = BUILTIN_LISTS.get(name);
  if (item) {
    const list = listOf(builtinType(item));
    list.facets.set("minLength", facet("1"));
    return list;
  }
  const facets = new Map([["whiteSpace", facet(whiteSpaceOf({ type: name }) ?? "collapse")]]);
  const bounds = INTEGER_BOUNDS.get(name);
  if (bounds) {
    facets.set("fractionDigits", facet("0", true));
    if (bounds[0]) facets.set("minInclusive", facet(bounds[0]));
    if (bounds[1]) facets.set("maxInclusive", facet(bounds[1]));
  }
  return {
    variety: "atomic",
    builtin: name,
    primitive: primitiveOf(name),
    facets,
    patterns: [],
    parts: [],
  };
};

/** The value with its whitespace normalised by the type. */
export const normalizeFor = (raw: string, type: SimpleType): string => {
  const whiteSpace = type.facets.get("whiteSpace")?.value ?? "preserve";
  return normalizeValue(raw, { whiteSpace: whiteSpace as "preserve" | "replace" | "collapse" });
};

/** Digits that count for the digit facets: no sign, no leading or trailing zeros. */
const digitsOf = (text: string): { total: number; fraction: number } => {
  const [intPart, fracPart = ""] = text.replace(/^[+-]/, "").split(".");
  const fraction = fracPart.replace(/0+$/, "").length;
  return { total: intPart.replace(/^0+/, "").length + fraction, fraction };
};

/** Whether a value fits a facet. An order that is not certain counts as fitting. */
const FITS: Record<string, (text: string, limit: string, type: SimpleType) => boolean> = {
  length: (text, limit, { builtin }) => (valueLength(text, builtin) ?? +limit) === +limit,
  minLength: (text, limit, { builtin }) => (valueLength(text, builtin) ?? +limit) >= +limit,
  maxLength: (text, limit, { builtin }) => (valueLength(text, builtin) ?? +limit) <= +limit,
  minInclusive: (text, limit, { primitive }) => (compareValues(text, limit, primitive) ?? 0) >= 0,
  maxInclusive: (text, limit, { primitive }) => (compareValues(text, limit, primitive) ?? 0) <= 0,
  minExclusive: (text, limit, { primitive }) => (compareValues(text, limit, primitive) ?? 1) > 0,
  maxExclusive: (text, limit, { primitive }) => (compareValues(text, limit, primitive) ?? -1) < 0,
  totalDigits: (text, limit) => digitsOf(text).total <= +limit,
  fractionDigits: (text, limit) => digitsOf(text).fraction <= +limit,
};

const fitsVariety = (text: string, type: SimpleType): boolean => {
  const fitsPart = (part: SimpleType | undefined, value: string) => !part || accepts(part, value);
  if (type.variety === "atomic") return isValidBuiltinType(text, type.builtin);
  if (type.variety === "union") return type.parts.some((member) => fitsPart(member, text));
  return (text.match(/\S+/g) ?? []).every((item) => fitsPart(type.parts[0], item));
};

/** Whether two values of the type are the same one. A value of a type that is not known is only equal as text. */
export const isSame = (type: SimpleType | undefined, first: string, second: string): boolean => {
  if (!type) return first === second;
  const [a, b] = [normalizeFor(first, type), normalizeFor(second, type)];
  if (type.variety === "atomic") return compareValues(a, b, type.primitive) === 0;
  if (type.variety === "union")
    return type.parts.some((part) =>
      part ? accepts(part, a) && accepts(part, b) && isSame(part, a, b) : a === b,
    );
  const [items, others] = [a.split(" "), b.split(" ")];
  return (
    items.length === others.length && items.every((x, i) => isSame(type.parts[0], x, others[i]))
  );
};

/** Whether the value is one of the type. */
export const accepts = (type: SimpleType, raw: string): boolean => {
  const text = normalizeFor(raw, type);
  return (
    fitsVariety(text, type) &&
    [...type.facets].every(([name, { value }]) => FITS[name]?.(text, value, type) ?? true) &&
    type.patterns.every((step) => step.some((pattern) => patternToRegExp(pattern).test(text))) &&
    (type.enumeration?.some((value) => isSame(type, value, text)) ?? true)
  );
};
