import { contentOf, openContentNodeOf, ownParticle } from "@lib/xsd/checks/content.js";
import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  occursNever,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { constraintOf } from "@lib/xsd/checks/exclusions.js";
import {
  NameConstraint,
  NameTest,
  ProcessContents,
  unionOf,
} from "@lib/xsd/utils/attributeWildcard.js";

/** A part of a content model in document order, with the group that an xs:group refers to in its place. */
export interface Particle {
  /** `unknown` is a group that is not loaded (ADR-009). */
  kind: "element" | "any" | "all" | "choice" | "sequence" | "unknown";
  /** The node that declares it. A group that is used twice gives two particles with one node. */
  node: Element;
  min: number;
  max: number;
  parts: Particle[];
}

/** What a type of XSD 1.1 accepts next to its particles (Structures 1.1, 3.4.1). */
export interface OpenContent {
  /** Whether it can be anywhere, or only after the rest. */
  mode: "interleave" | "suffix";
  /** Accepts the elements, as an xs:any that is not among the particles. */
  wildcard: Particle;
  /** The xs:any nodes of the types that this one extends: it also accepts what those accept. */
  inherited: Element[];
}

/** The particle that holds all of the content, with what it accepts besides. */
export interface ContentModel extends Particle {
  open?: OpenContent;
}

export const isLeaf = ({ kind }: Particle): boolean => kind === "element" || kind === "any";

/** The xs:element and xs:any particles in a content model, in order. */
export const leavesOf = (particle: Particle): Particle[] =>
  isLeaf(particle) ? [particle] : particle.parts.flatMap(leavesOf);

/** The order in which particles take a child: an xs:element goes before an xs:any (Structures 1.1, 3.8.4.2). */
export const elementsFirst = (leaves: Particle[]): Particle[] => [
  ...leaves.filter(({ kind }) => kind === "element"),
  ...leaves.filter(({ kind }) => kind === "any"),
];

const occursOf = (node: Element, attribute: string): number => {
  const [value = "1"] = tokensOf(node, attribute);
  return value === "unbounded" ? Infinity : Number(value);
};

/** How an xs:any validates what it accepts. An extension of xs:anyType inherits a lax one, without a node of its own. */
export const processContentsOf = (wildcard: Element): ProcessContents =>
  wildcard.localName === "any"
    ? ((tokensOf(wildcard, "processContents")[0] ?? "strict") as ProcessContents)
    : "lax";

/** The particle that a node in a content model stands for; undefined when it never occurs. */
export const particleOf = (node: Element, definitions: Definitions): Particle | undefined => {
  if (occursNever(node)) return undefined;
  const occurs = { min: occursOf(node, "minOccurs"), max: occursOf(node, "maxOccurs") };
  if (node.localName === "group") {
    const group = definitions.find("group", node);
    const content = group && particleOf(childrenOf(group)[0], definitions);
    return { ...(content ?? { kind: "unknown", node, parts: [] }), ...occurs };
  }
  const kind = node.localName as Particle["kind"];
  const children = kind === "element" ? [] : childrenOf(node);
  const parts = children.flatMap((part) => particleOf(part, definitions) ?? []);
  // An xs:all in an xs:all, by an xs:group of XSD 1.1, occurs once: its parts are those of the outer one
  const flat = parts.flatMap((part) =>
    kind === "all" && part.kind === "all" ? part.parts : [part],
  );
  return { kind, node, ...occurs, parts: flat };
};

/** The content model of an extension of a base with content, by something that has content itself. */
const extensionOf = (
  base: ContentModel,
  own: Particle,
  { xsdVersion }: Definitions,
): ContentModel => {
  const { open } = base;
  // Structures 1.1, 3.4.2.3.3 and 3.9.6.2. In any other case `checkContentModels` rejects the xs:all in the xs:sequence
  const isOneAll = xsdVersion === "1.1" && [base, own].every(({ kind }) => kind === "all");
  if (isOneAll && base.min === own.min)
    return { ...own, parts: [...base.parts, ...own.parts], open };
  return { kind: "sequence", node: own.node, min: 1, max: 1, parts: [base, own], open };
};

/** Whether a type has mixed content without child elements: in 1.1 that is an empty xs:sequence, which no xs:all can extend. */
const isMixedSequence = (type: Type, definitions: Definitions): boolean =>
  definitions.xsdVersion === "1.1" && contentOf(type, definitions)?.kind === "mixed";

/** The content model of a type with what an extension inherits, without its own open content. */
const explicitModelOf = (type: Element, definitions: Definitions): ContentModel | undefined => {
  const node = ownParticle(type);
  const own = node && particleOf(node, definitions);
  const derivation = derivationOf(type);
  if (derivation?.localName !== "extension") return own;

  const baseType = definitions.baseOf(type);
  // Without a `namespace` the extension itself reads as the xs:any that xs:anyType has
  const base: ContentModel | undefined =
    baseType === "xs:anyType"
      ? { kind: "any", node: derivation, min: 0, max: Infinity, parts: [] }
      : contentModelOf(baseType, definitions);
  if (own && base) return extensionOf(base, own, definitions);
  if (own?.kind === "all" && isMixedSequence(baseType, definitions))
    return { kind: "sequence", node: own.node, min: 1, max: 1, parts: [own] };
  return own ?? base;
};

/** The content model of a type with what an extension inherits; undefined when it cannot have child elements. */
export const contentModelOf = (type: Type, definitions: Definitions): ContentModel | undefined => {
  if (typeof type !== "object" || type.localName !== "complexType") return undefined;
  const explicit = explicitModelOf(type, definitions);
  const opener = openContentNodeOf(type, definitions);
  if (!opener) return explicit;
  const [node] = childrenOf(opener);
  const { wildcard, inherited = [] } = explicit?.open ?? {};
  return {
    ...(explicit ?? { kind: "sequence", node: type, min: 1, max: 1, parts: [] }),
    open: {
      mode: tokensOf(opener, "mode")[0] === "suffix" ? "suffix" : "interleave",
      wildcard: { kind: "any", node, min: 0, max: Infinity, parts: [] },
      inherited: wildcard ? [wildcard.node, ...inherited] : [],
    },
  };
};

/** Which names an xs:any in a content model allows, or that of its open content with those that it extends. */
export const wildcardConstraintOf = (
  any: Element,
  { open }: ContentModel,
  definitions: Definitions,
  isSibling?: NameTest,
): NameConstraint => {
  const inherited = any === open?.wildcard.node ? open.inherited : [];
  return [any, ...inherited]
    .map((node) => constraintOf(node, definitions, isSibling))
    .reduce(unionOf);
};
