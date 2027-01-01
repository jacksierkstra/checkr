import { XsdVersion } from "@lib/types/xsdVersion.js";
import { Assertion, assertionFault } from "@lib/xsd/checks/assertions.js";
import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import {
  INTEGER_BOUNDS,
  WhiteSpace,
  hasTimezone,
  isValidBuiltinType,
  normalizeSpace,
  whiteSpaceOf,
} from "@lib/xsd/utils/builtinTypeCheck.js";
import { compareValues } from "@lib/xsd/utils/compareValues.js";
import { namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";
import { valueLength } from "@lib/xsd/utils/valueLength.js";
import { patternToRegExp } from "@lib/xsd/utils/xsdPattern.js";
import { AtomicValue, UNTYPED } from "@lib/xsd/xpath/item.js";
import { StaticContext } from "@lib/xsd/xpath/names.js";

export interface Facet {
  value: string;
  fixed: boolean;
}

/** A value as a document or schema has it. */
export interface Written {
  raw: string;
  /** The element that it stands on, which knows the prefixes of the names in it. */
  at: Element;
}

/** A simple type with all that it inherits. */
export interface SimpleType {
  variety: "atomic" | "list" | "union";
  /** The version of XSD whose rules decide which values are valid, and which are the same. */
  xsdVersion: XsdVersion;
  /** The nearest built-in type, and the primitive type that it derives from. For a list these stand for its length. */
  builtin: string;
  primitive: string;
  /** The facets of which a type has one, by name. */
  facets: Map<string, Facet>;
  enumeration?: Written[];
  /** The patterns of each derivation step: a value fits one of each. */
  patterns: string[][];
  /** With those of the base type: a value satisfies each. */
  assertions: Assertion[];
  /** The item type of a list or the member types of a union; undefined for one that is not known. */
  parts: (SimpleType | undefined)[];
}

const BUILTIN_LISTS = new Map([
  ["xs:NMTOKENS", "xs:NMTOKEN"],
  ["xs:IDREFS", "xs:IDREF"],
  ["xs:ENTITIES", "xs:ENTITY"],
]);

const facet = (value: string, fixed = false): Facet => ({ value, fixed });

export const listOf = (item: SimpleType | undefined, xsdVersion: XsdVersion): SimpleType => ({
  variety: "list",
  xsdVersion,
  builtin: "xs:NMTOKENS",
  primitive: "xs:NMTOKENS",
  facets: new Map([["whiteSpace", facet("collapse", true)]]),
  patterns: [],
  assertions: [],
  parts: [item],
});

export const unionOf = (
  members: (SimpleType | undefined)[],
  xsdVersion: XsdVersion,
): SimpleType => ({
  variety: "union",
  xsdVersion,
  builtin: "xs:anySimpleType",
  primitive: "xs:anySimpleType",
  facets: new Map(),
  patterns: [],
  assertions: [],
  parts: members,
});

export const builtinType = (name: string, xsdVersion: XsdVersion): SimpleType => {
  if (name === "xs:error") return unionOf([], xsdVersion); // Structures 1.1, 3.16.7.3
  const item = BUILTIN_LISTS.get(name);
  if (item) {
    const list = listOf(builtinType(item, xsdVersion), xsdVersion);
    list.facets.set("minLength", facet("1"));
    return list;
  }
  const facets = new Map([["whiteSpace", facet(whiteSpaceOf(name))]]);
  const bounds = INTEGER_BOUNDS.get(name);
  if (bounds) {
    facets.set("fractionDigits", facet("0", true));
    if (bounds[0]) facets.set("minInclusive", facet(bounds[0]));
    if (bounds[1]) facets.set("maxInclusive", facet(bounds[1]));
  }
  if (name === "xs:dateTimeStamp") facets.set("explicitTimezone", facet("required", true));
  return {
    variety: "atomic",
    xsdVersion,
    builtin: name,
    primitive: primitiveOf(name),
    facets,
    patterns: [],
    assertions: [],
    parts: [],
  };
};

/** The member type of a union that a value belongs to: the first that accepts it (Datatypes 1.0, 2.5.1.3). */
export const memberOf = (union: SimpleType, value: Written): SimpleType | undefined =>
  union.parts.find((part) => part && accepts(part, value));

/** The value with its whitespace normalised by the type. In a union the member type that accepts it decides. */
export const normalizeFor = (value: Written, type: SimpleType): string => {
  if (type.variety !== "union")
    return normalizeSpace(value.raw, type.facets.get("whiteSpace")?.value as WhiteSpace);
  const member = memberOf(type, value);
  return member ? normalizeFor(value, member) : value.raw;
};

/** The namespace and local name of an xs:QName or xs:NOTATION. A prefix that is not declared is only equal to itself. */
export const expandedName = (text: string, at: Element): string => {
  const [localName, prefix = ""] = text.split(":").reverse();
  return `{${namespaceOfPrefix(prefix, at) ?? (prefix && `${prefix}:`)}}${localName}`;
};

const isName = ({ primitive }: SimpleType): boolean =>
  primitive === "xs:QName" || primitive === "xs:NOTATION";

/** The items of a normalised list. */
export const itemsOf = (text: string): string[] => (text ? text.split(" ") : []);

/** The values that an XPath expression sees of a valid value: one for each item of a list. */
export const valuesOf = (
  type: SimpleType,
  value: Written,
  namespaceOf: StaticContext["namespaceOf"],
): AtomicValue[] => {
  const text = normalizeFor(value, type);
  const partValues = (part: SimpleType | undefined, raw: string): AtomicValue[] =>
    part ? valuesOf(part, { ...value, raw }, namespaceOf) : [{ type: UNTYPED, text: raw }];
  if (type.variety === "union") return partValues(memberOf(type, value), value.raw);
  if (type.variety === "list")
    return itemsOf(text).flatMap((item) => partValues(type.parts[0], item));
  const { builtin, primitive } = type;
  // The two types above the primitive ones say nothing about the value
  if (primitive === "xs:anySimpleType") return partValues(undefined, text);
  if (!isName(type)) return [{ type: builtin, text }];
  const [, prefix = ""] = text.split(":").reverse();
  return [{ type: builtin, text, namespace: namespaceOf(prefix) ?? "" }];
};

/**
 * The assertions that a valid value does not satisfy. A prefix in the value means what it does in the schema, as in an
 * enumeration.
 */
const assertionFaults = (type: SimpleType, value: Written, text: string): ValueFault[] =>
  type.assertions.flatMap((assertion) => {
    const { test, names } = assertion;
    const fault = assertionFault(assertion, valuesOf(type, value, names.namespaceOf));
    if (!fault) return [];
    const reason = `${fault}, but found "${text}"`;
    return [{ kind: "assertion" as const, reason, expected: test, actual: text }];
  });

/** Digits that count for the digit facets: no sign, no leading or trailing zeros. */
const digitsOf = (text: string): { total: number; fraction: number } => {
  const [intPart, fracPart = ""] = text.replace(/^[+-]/, "").split(".");
  const fraction = fracPart.replace(/0+$/, "").length;
  return { total: intPart.replace(/^0+/, "").length + fraction, fraction };
};

/** What is wrong with a value. The reason reads as "X must be ..., but found ...". */
export interface ValueFault {
  kind: "type" | "enumeration" | "pattern" | "range" | "assertion";
  reason: string;
  expected?: unknown;
  actual?: unknown;
}

/** What each facet measures in a value, and what must hold for that. A length can be undefined: then it always fits. */
interface Measure {
  relation: string;
  of(text: string, type: SimpleType): number | string | undefined;
  /** Whether the order of what was measured and the limit is right. */
  holds(order: number): boolean;
}

const isAtLeast = (order: number): boolean => order >= 0;
const isAtMost = (order: number): boolean => order <= 0;

const lengthOf = (text: string, { builtin }: SimpleType) => valueLength(text, builtin);

/** The facets that count something. */
const COUNTS: Record<string, Measure> = {
  length: { relation: "a length of", of: lengthOf, holds: (order) => order === 0 },
  minLength: { relation: "a minimum length of", of: lengthOf, holds: isAtLeast },
  maxLength: { relation: "a maximum length of", of: lengthOf, holds: isAtMost },
  totalDigits: {
    relation: "a maximum number of digits of",
    of: (text) => digitsOf(text).total,
    holds: isAtMost,
  },
  fractionDigits: {
    relation: "a maximum number of fraction digits of",
    of: (text) => digitsOf(text).fraction,
    holds: isAtMost,
  },
};

/** The facets that limit the value itself. */
const BOUNDS: Record<string, Omit<Measure, "of">> = {
  minInclusive: { relation: "greater than or equal to", holds: isAtLeast },
  maxInclusive: { relation: "less than or equal to", holds: isAtMost },
  minExclusive: { relation: "greater than", holds: (order) => order > 0 },
  maxExclusive: { relation: "less than", holds: (order) => order < 0 },
};

/** Datatypes 1.1, 4.3.14.3. */
const timezoneFault = (rule: string, text: string): ValueFault | undefined => {
  const isRequired = rule === "required";
  if (rule === "optional" || hasTimezone(text) === isRequired) return undefined;
  return {
    kind: "type",
    reason: `must have ${isRequired ? "a" : "no"} timezone, but found "${text}"`,
    expected: isRequired ? "a timezone" : "no timezone",
    actual: text,
  };
};

/** A value without a certain order, such as NaN, is outside every limit. */
const facetFault = (
  name: string,
  limit: string,
  text: string,
  type: SimpleType,
): ValueFault | undefined => {
  const count = COUNTS[name];
  if (count) {
    const actual = count.of(text, type);
    if (actual === undefined || count.holds(Number(actual) - Number(limit))) return undefined;
    const noun = name.endsWith("ength") ? "length" : "number";
    return {
      kind: "range",
      reason: `must have ${count.relation} ${limit}, but found ${noun} ${actual}`,
      expected: Number(limit),
      actual,
    };
  }
  if (name === "explicitTimezone") return timezoneFault(limit, text);
  const bound = BOUNDS[name];
  if (!bound) return undefined;
  // In 1.1 no value is in order with NaN, not even itself (Datatypes 1.1, 3.3.4.1)
  const isOutOfOrder = type.xsdVersion === "1.1" && limit === "NaN";
  const order = isOutOfOrder
    ? undefined
    : compareValues(text, limit, type.primitive, type.xsdVersion);
  if (order !== undefined && bound.holds(order)) return undefined;
  return {
    kind: "range",
    reason: `must have a value ${bound.relation} ${limit}, but found ${text}`,
    expected: limit,
    actual: text,
  };
};

/** What is wrong with a value besides its facets. */
const typeFaults = (text: string, value: Written, type: SimpleType): ValueFault[] => {
  const fault = (reason: string, expected: string, actual: string): ValueFault[] => [
    { kind: "type", reason, expected, actual },
  ];
  if (type.variety === "atomic")
    return isValidBuiltinType(text, type.builtin, type.xsdVersion)
      ? []
      : fault(`must be a valid ${type.builtin}, but found "${text}"`, type.builtin, text);
  if (type.variety === "union")
    return type.parts.some((part) => !part || accepts(part, value))
      ? []
      : fault(`must fit a member type of its union, but found "${text}"`, "a member type", text);
  const [item] = type.parts;
  return itemsOf(text)
    .filter((raw) => item && !accepts(item, { ...value, raw }))
    .flatMap((raw) => fault(`must be a list, in which "${raw}" does not fit`, "a list", raw));
};

/** The type and normalised text of a value of a union. In 1.1 a list of one item is the same value as that item (Datatypes 1.1, 2.2.2). */
const valueIn = (union: SimpleType, value: Written): [SimpleType, Written] | undefined => {
  const member = memberOf(union, value);
  if (!member) return undefined;
  const normal = { ...value, raw: normalizeFor(value, member) };
  const [item] = member.parts;
  if (member.xsdVersion === "1.0" || !item) return [member, normal];
  if (member.variety === "union") return valueIn(member, value);
  const isItem = member.variety === "list" && itemsOf(normal.raw).length === 1;
  if (!isItem) return [member, normal];
  return item.variety === "union" ? valueIn(item, normal) : [item, normal];
};

/** Whether two normalised values of an atomic type are the same one. */
const isSameAtom = (type: SimpleType, { raw: a, at }: Written, other: Written): boolean => {
  const { primitive, xsdVersion } = type;
  const b = other.raw;
  if (![a, b].every((text) => isValidBuiltinType(text, primitive, xsdVersion))) return a === b;
  return isName(type)
    ? expandedName(a, at) === expandedName(b, other.at)
    : compareValues(a, b, primitive, xsdVersion) === 0;
};

/** Whether two values of the type are the same one. A value of a type that is not known is only equal as text. */
export const isSame = (type: SimpleType | undefined, first: Written, second: Written): boolean => {
  if (!type) return first.raw === second.raw;
  if (type.variety === "union") {
    const values = [valueIn(type, first), valueIn(type, second)];
    if (!values[0] || !values[1]) return first.raw === second.raw;
    const [[member, a], [other, b]] = [values[0], values[1]];
    const isComparable = member.variety === "atomic" && other.variety === "atomic";
    if (member !== other && !(isComparable && member.primitive === other.primitive)) return false;
    return isSame(member, a, b);
  }
  const [a, b] = [normalizeFor(first, type), normalizeFor(second, type)];
  if (type.variety === "atomic")
    return isSameAtom(type, { ...first, raw: a }, { ...second, raw: b });
  const [items, others] = [itemsOf(a), itemsOf(b)];
  return (
    items.length === others.length &&
    items.every((raw, i) => isSame(type.parts[0], { ...first, raw }, { ...second, raw: others[i] }))
  );
};

const enumerationFaults = (
  type: SimpleType,
  enumeration: Written[],
  value: Written,
  text: string,
): ValueFault[] => {
  if (enumeration.some((allowed) => isSame(type, allowed, value))) return [];
  const expected = enumeration.map(({ raw }) => raw);
  const reason = `must be one of [${expected.join(", ")}], but found "${text}"`;
  return [{ kind: "enumeration", reason, expected, actual: text }];
};

/** What is wrong with a value of the type. The only check of a simple value, for a document and for a schema. */
export const faultsOf = (type: SimpleType, value: Written): ValueFault[] => {
  const text = normalizeFor(value, type);
  const wrongType = typeFaults(text, value, type);
  const isReadable = type.variety !== "atomic" || wrongType.length === 0;
  const faults: ValueFault[] = [];
  const { enumeration, patterns, facets, xsdVersion } = type;
  if (isReadable && enumeration) faults.push(...enumerationFaults(type, enumeration, value, text));
  for (const step of patterns.filter(
    (s) => !s.some((p) => patternToRegExp(p, xsdVersion).test(text)),
  ))
    faults.push({
      kind: "pattern",
      reason: `must match pattern "${step.join("|")}", but found "${text}"`,
      expected: step.join("|"),
      actual: text,
    });
  for (const [name, facet] of isReadable ? facets : []) {
    const fault = facetFault(name, facet.value, text, type);
    if (fault) faults.push(fault);
  }
  if (wrongType.length === 0) faults.push(...assertionFaults(type, value, text));
  return [...faults, ...wrongType];
};

/** Whether the value is one of the type. */
export const accepts = (type: SimpleType, value: Written): boolean =>
  faultsOf(type, value).length === 0;
