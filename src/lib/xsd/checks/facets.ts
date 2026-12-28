import { ValidationError } from "@lib/types/validation.js";
import { schemaNodes } from "@lib/xsd/checks/names.js";
import {
  SimpleType,
  accepts,
  builtinType,
  listOf,
  normalizeFor,
  unionOf,
} from "@lib/xsd/checks/simpleType.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directChildElements, directXsdChildren } from "@lib/xsd/pipeline/steps/ownNodes.js";
import { FACET_NAMES } from "@lib/xsd/utils/builtinNames.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";
import { compareValues } from "@lib/xsd/utils/compareValues.js";

const LENGTHS = ["length", "minLength", "maxLength"];
const BOUNDS = ["minInclusive", "minExclusive", "maxInclusive", "maxExclusive"];
const DIGITS = ["totalDigits", "fractionDigits"];

/** The facets of an atomic type besides pattern, whiteSpace and enumeration, by primitive type (Datatypes 1.0, 4.1.5). */
const EXTRA_FACETS = new Map<string, string[]>([
  ...["string", "hexBinary", "base64Binary", "anyURI", "QName", "NOTATION"].map(
    (name) => [`xs:${name}`, LENGTHS] as const,
  ),
  ["xs:decimal", [...BOUNDS, ...DIGITS]],
  ["xs:boolean", []],
  ["xs:anySimpleType", []],
]);

const isAllowed = (name: string, { variety, primitive }: SimpleType): boolean => {
  if (name === "pattern") return true;
  if (name === "enumeration") return primitive !== "xs:boolean";
  if (variety === "union") return false;
  if (name === "whiteSpace") return true;
  if (variety === "list") return LENGTHS.includes(name);
  return (EXTRA_FACETS.get(primitive) ?? BOUNDS).includes(name);
};

type Relation = "<" | "<=" | "=" | ">=" | ">";

const HOLDS: Record<Relation, (order: number) => boolean> = {
  "<": (order) => order < 0,
  "<=": (order) => order <= 0,
  "=": (order) => order === 0,
  ">=": (order) => order >= 0,
  ">": (order) => order > 0,
};

/** How a facet must relate to the others of its own step and of the base type (Datatypes 1.0, 4.3). */
const RELATIONS: Record<string, Record<string, Relation>> = {
  length: { length: "=", minLength: ">=", maxLength: "<=" },
  minLength: { length: "<=", minLength: ">=", maxLength: "<=" },
  maxLength: { length: ">=", minLength: ">=", maxLength: "<=" },
  minInclusive: { minInclusive: ">=", minExclusive: ">", maxInclusive: "<=", maxExclusive: "<" },
  minExclusive: { minInclusive: ">=", minExclusive: ">=", maxInclusive: "<", maxExclusive: "<" },
  maxInclusive: { minInclusive: ">=", minExclusive: ">", maxInclusive: "<=", maxExclusive: "<" },
  maxExclusive: { minInclusive: ">", minExclusive: ">", maxInclusive: "<=", maxExclusive: "<=" },
  totalDigits: { totalDigits: "<=", fractionDigits: ">=" },
  fractionDigits: { totalDigits: "<=", fractionDigits: "<=" },
  whiteSpace: { whiteSpace: ">=" },
};

/** Facets that may not be in one step together. */
const NOT_TOGETHER: Record<string, string[]> = {
  length: ["minLength", "maxLength"],
  minLength: ["length"],
  maxLength: ["length"],
  minInclusive: ["minExclusive"],
  minExclusive: ["minInclusive"],
  maxInclusive: ["maxExclusive"],
  maxExclusive: ["maxInclusive"],
};

const WHITE_SPACES = ["preserve", "replace", "collapse"];

const compareFacets = (name: string, a: string, b: string, primitive: string) => {
  if (name === "whiteSpace") return WHITE_SPACES.indexOf(a) - WHITE_SPACES.indexOf(b);
  return compareValues(a, b, BOUNDS.includes(name) ? primitive : "xs:decimal");
};

interface Step {
  base: SimpleType;
  /** The base type with the facets of this step that were read so far. */
  type: SimpleType;
  /** The names of those facets. */
  own: Set<string>;
}

/**
 * Whether two facets of one step contradict each other. A length can only be there with the minLength or maxLength that
 * the base type has too (Datatypes 1.0, 4.3.1.4).
 */
const isForbiddenPair = (name: string, value: string, other: string, { base, type }: Step) => {
  if (name !== "length" && other !== "length") return true;
  const [limit, limitValue] =
    name === "length" ? [other, type.facets.get(other)?.value] : [name, value];
  return Number(base.facets.get(limit)?.value) !== Number(limitValue);
};

/** Why a facet that a type has once does not fit the others; undefined when it does. */
const relationFault = (name: string, value: string, step: Step): string | undefined => {
  const { type, own } = step;
  if (own.has(name)) return "is given twice";
  const forbidden = NOT_TOGETHER[name]?.find(
    (other) => own.has(other) && isForbiddenPair(name, value, other, step),
  );
  if (forbidden) return `cannot be together with ${forbidden}`;
  const inherited = type.facets.get(name);
  const orderTo = (limit: string) => compareFacets(name, value, limit, type.primitive);
  if (inherited?.fixed && orderTo(inherited.value) !== 0)
    return `is fixed to "${inherited.value}" in the base type`;

  const broken = Object.entries(RELATIONS[name]).find(([other, relation]) => {
    const limit = type.facets.get(other)?.value;
    const order = limit === undefined ? undefined : orderTo(limit);
    // One step may exclude a value from both sides, but not after another step did
    const isEmptyRange = order === 0 && own.has(other) && /^m..Exclusive$/.test(name);
    if (isEmptyRange && other.endsWith("Exclusive")) return false;
    return order !== undefined && !HOLDS[relation](order);
  });
  return broken && `must be ${broken[1]} the ${broken[0]} "${type.facets.get(broken[0])?.value}"`;
};

const isInBase = (name: string, raw: string, base: SimpleType): boolean => {
  if (name === "enumeration") return accepts(base, raw);
  return !BOUNDS.includes(name) || isValidBuiltinType(normalizeFor(raw, base), base.builtin);
};

/** Adds one facet to the type of the step, or reports why it does not fit. */
const applyFacet = (node: Element, step: Step): ValidationError[] => {
  const { base, type, own } = step;
  const name = node.localName;
  const raw = node.getAttribute("value") ?? "";
  const report = (reason: string) => [invalid(`${tagOf(node)} with "${raw}" ${reason}.`, raw)];

  if (!isAllowed(name, base))
    return [invalid(`${tagOf(node)} does not apply to its base type.`, name)];
  if (!isInBase(name, raw, base)) return report("is not a value of the base type");
  if (name === "pattern" || name === "enumeration") return [];
  const value = BOUNDS.includes(name) ? normalizeFor(raw, base) : raw.trim();
  const fault = relationFault(name, value, step);
  if (fault) return report(fault);
  own.add(name);
  const isFixed = /^\s*(true|1)\s*$/.test(node.getAttribute("fixed") ?? "");
  type.facets.set(name, { value, fixed: isFixed || Boolean(type.facets.get(name)?.fixed) });
  return [];
};

/** The base type with the facets of a restriction, and the errors in those. */
const restrict = (base: SimpleType, restriction: Element) => {
  const facets = directChildElements(restriction).filter((c) => FACET_NAMES.has(c.localName));
  const valuesOf = (name: string) =>
    facets.filter((f) => f.localName === name).map((f) => f.getAttribute("value") ?? "");
  const patterns = valuesOf("pattern");
  const enumeration = valuesOf("enumeration");
  const type: SimpleType = {
    ...base,
    facets: new Map(base.facets),
    patterns: patterns.length > 0 ? [...base.patterns, patterns] : base.patterns,
    enumeration: enumeration.length > 0 ? enumeration : base.enumeration,
  };
  const step = { base, type, own: new Set<string>() };
  return { type, errors: facets.flatMap((node) => applyFacet(node, step)) };
};

/** Reports each facet that does not fit its base type or another facet. Needs a schema without other mistakes. */
export const checkFacets = (root: Element): ValidationError[] => {
  const targetNamespace = root.getAttribute("targetNamespace") ?? "";
  const globalTypes = new Map(
    directChildElements(root)
      .filter(({ localName }) => localName === "simpleType" || localName === "complexType")
      .map((node) => [node.getAttribute("name")?.trim(), node]),
  );
  const errors: ValidationError[] = [];
  const types = new Map<Element, SimpleType | undefined>();

  /** Undefined for a type that is not loaded, or that has no simple content. */
  const typeNamed = (qname: string, node: Element): SimpleType | undefined => {
    if (qname === "xs:anyType") return undefined;
    if (qname.startsWith("xs:")) return builtinType(qname);
    const [localName, prefix = ""] = qname.split(":").reverse();
    const definition = globalTypes.get(localName);
    const isLocal = (node.lookupNamespaceURI(prefix) ?? "") === targetNamespace;
    return definition && isLocal ? typeOf(definition) : undefined;
  };

  const typesIn = (node: Element, attribute: string): (SimpleType | undefined)[] => [
    ...(node.getAttribute(attribute)?.match(/\S+/g) ?? []).map((name) => typeNamed(name, node)),
    ...directXsdChildren(node, "simpleType").map(typeOf),
  ];

  const readType = (node: Element): SimpleType | undefined => {
    switch (node.localName) {
      case "simpleType":
      case "complexType":
      case "simpleContent": {
        const content = directChildElements(node).find((c) => c.localName !== "annotation");
        return content && typeOf(content);
      }
      case "list":
        return listOf(typesIn(node, "itemType")[0]);
      case "union":
        return unionOf(typesIn(node, "memberTypes"));
      case "extension":
        return typesIn(node, "base")[0];
      case "restriction": {
        // In simple content an inline type narrows the base, and takes its place
        const base = typesIn(node, "base").pop();
        if (!base) return undefined;
        const { type, errors: found } = restrict(base, node);
        errors.push(...found);
        return type;
      }
      default:
        return undefined;
    }
  };

  /** The type that a simpleType or complexType defines, or that one of the elements in it does. */
  const typeOf = (node: Element): SimpleType | undefined => {
    if (!types.has(node)) {
      types.set(node, undefined); // For a type that is made of itself
      types.set(node, readType(node));
    }
    return types.get(node);
  };

  schemaNodes(root)
    .filter(({ localName }) => localName === "restriction")
    .forEach(typeOf);
  return errors;
};
