import { ValidationError } from "@lib/types/validation.js";
import { Assertion, Assertions } from "@lib/xsd/checks/assertions.js";
import { Definitions, Type, childrenOf, isTrue } from "@lib/xsd/checks/definitions.js";
import {
  SimpleType,
  Written,
  accepts,
  builtinType,
  listOf,
  normalizeFor,
  unionOf,
} from "@lib/xsd/checks/simpleType.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directChildElements } from "@lib/xsd/utils/nodes.js";
import { FACET_NAMES } from "@lib/xsd/utils/builtinNames.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";
import { TO_DATE_TIME, compareValues } from "@lib/xsd/utils/compareValues.js";

const LENGTHS = ["length", "minLength", "maxLength"];
const BOUNDS = ["minInclusive", "minExclusive", "maxInclusive", "maxExclusive"];
const DIGITS = ["totalDigits", "fractionDigits"];

/** The facets of an atomic type besides pattern, whiteSpace and enumeration, by primitive type (Datatypes 1.0, 4.1.5, and 1.1, 4.1.5). */
const EXTRA_FACETS = new Map<string, readonly string[]>([
  ...["string", "hexBinary", "base64Binary", "anyURI", "QName", "NOTATION"].map(
    (name) => [`xs:${name}`, LENGTHS] as const,
  ),
  ...[...TO_DATE_TIME.keys()].map((name) => [name, [...BOUNDS, "explicitTimezone"]] as const),
  ["xs:decimal", [...BOUNDS, ...DIGITS]],
  ["xs:boolean", []],
  ["xs:anySimpleType", []],
]);

const isAllowed = (name: string, { variety, primitive }: SimpleType): boolean => {
  if (name === "pattern" || name === "assertion") return true;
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
  explicitTimezone: { explicitTimezone: ">=" },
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

const compareFacets = (
  name: string,
  a: string,
  b: string,
  { primitive, xsdVersion }: SimpleType,
) => {
  // Only "optional" can become another value (Datatypes 1.1, 4.3.14.4)
  if (name === "explicitTimezone") return a === b ? 0 : b === "optional" ? 1 : -1;
  if (name === "whiteSpace") return WHITE_SPACES.indexOf(a) - WHITE_SPACES.indexOf(b);
  return compareValues(a, b, BOUNDS.includes(name) ? primitive : "xs:decimal", xsdVersion);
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
  const orderTo = (limit: string) => compareFacets(name, value, limit, type);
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

const writtenIn = (node: Element): Written => ({ raw: node.getAttribute("value") ?? "", at: node });

const isInBase = (name: string, value: Written, base: SimpleType): boolean => {
  if (name === "enumeration") return accepts(base, value);
  return (
    !BOUNDS.includes(name) ||
    isValidBuiltinType(normalizeFor(value, base), base.builtin, base.xsdVersion)
  );
};

/** Adds one facet to the type of the step, or reports why it does not fit. */
const applyFacet = (node: Element, step: Step): ValidationError[] => {
  const { base, type, own } = step;
  const name = node.localName;
  const written = writtenIn(node);
  const { raw } = written;
  const report = (reason: string) => [invalid(`${tagOf(node)} with "${raw}" ${reason}.`, raw)];

  if (!isAllowed(name, base))
    return [invalid(`${tagOf(node)} does not apply to its base type.`, name)];
  if (!isInBase(name, written, base)) return report("is not a value of the base type");
  if (["pattern", "enumeration", "assertion"].includes(name)) return [];
  const value = BOUNDS.includes(name) ? normalizeFor(written, base) : raw.trim();
  const fault = relationFault(name, value, step);
  if (fault) return report(fault);
  own.add(name);
  type.facets.set(name, {
    value,
    fixed: isTrue(node, "fixed") || Boolean(type.facets.get(name)?.fixed),
  });
  return [];
};

/** The base type with the facets of a restriction, and the errors in those. */
const restrict = (base: SimpleType, restriction: Element, assertions: Assertion[]) => {
  const facets = directChildElements(restriction).filter((c) =>
    FACET_NAMES[base.xsdVersion].has(c.localName),
  );
  const valuesOf = (name: string) =>
    facets.filter(({ localName }) => localName === name).map(writtenIn);
  const patterns = valuesOf("pattern").map(({ raw }) => raw);
  const enumeration = valuesOf("enumeration");
  const type: SimpleType = {
    ...base,
    facets: new Map(base.facets),
    patterns: patterns.length > 0 ? [...base.patterns, patterns] : base.patterns,
    enumeration: enumeration.length > 0 ? enumeration : base.enumeration,
    assertions: [...base.assertions, ...assertions],
  };
  const step = { base, type, own: new Set<string>() };
  return { type, errors: facets.flatMap((node) => applyFacet(node, step)) };
};

/** The simple types of a schema with all that they inherit, read when they are asked for. */
export class SimpleTypes {
  /** What is wrong with the facets of the types that were read. */
  readonly errors: ValidationError[] = [];
  private types = new Map<Element, SimpleType | undefined>();

  constructor(
    private definitions: Definitions,
    private assertions: Assertions,
  ) {}

  /** The type of a value; undefined for a type that is not loaded, or that has no simple content. */
  typeOf(type: Type): SimpleType | undefined {
    if (type === undefined || type === "xs:anyType") return undefined;
    return typeof type === "string"
      ? builtinType(type, this.definitions.xsdVersion)
      : this.typeIn(type);
  }

  /** The type that a simpleType or complexType defines, or that one of the elements in it does. */
  typeIn(node: Element): SimpleType | undefined {
    if (!this.types.has(node)) {
      this.types.set(node, undefined); // For a union that contains itself
      this.types.set(node, this.read(node));
    }
    return this.types.get(node);
  }

  private typesIn(node: Element, attribute: string): (SimpleType | undefined)[] {
    return this.definitions.typesIn(node, attribute).map((type) => this.typeOf(type));
  }

  /** In 1.1 no value is validated against xs:NOTATION itself (Datatypes 1.1, 3.3.19), so as a member it accepts none. */
  private membersIn(union: Element): (SimpleType | undefined)[] {
    return this.typesIn(union, "memberTypes").filter(
      (type) => type?.primitive !== "xs:NOTATION" || type.enumeration || type.xsdVersion === "1.0",
    );
  }

  private read(node: Element): SimpleType | undefined {
    const { xsdVersion } = this.definitions;
    switch (node.localName) {
      case "simpleType":
      case "complexType":
      case "simpleContent": {
        const [content] = childrenOf(node);
        return content && this.typeIn(content);
      }
      case "list":
        return listOf(this.typesIn(node, "itemType")[0], xsdVersion);
      case "union":
        return unionOf(this.membersIn(node), xsdVersion);
      case "extension":
        return this.typesIn(node, "base")[0];
      case "restriction": {
        // In simple content an inline type narrows the base, and takes its place
        const base = this.typesIn(node, "base").pop();
        if (!base) return undefined;
        const { type, errors } = restrict(base, node, this.assertions.in(node, "assertion"));
        this.errors.push(...errors);
        return type;
      }
      default:
        return undefined;
    }
  }
}

/** Reports each facet that does not fit its base type or another facet. */
export const checkFacets = (
  { nodes }: Definitions,
  simpleTypes: SimpleTypes,
): ValidationError[] => {
  nodes
    .filter(({ localName }) => localName === "restriction")
    .forEach((node) => simpleTypes.typeIn(node));
  return simpleTypes.errors;
};
