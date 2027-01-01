import { contentOf, ownParticle } from "@lib/xsd/checks/content.js";
import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  occursNever,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { ProcessContents } from "@lib/xsd/utils/attributeWildcard.js";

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
const extensionOf = (base: Particle, own: Particle, { xsdVersion }: Definitions): Particle => {
  // Structures 1.1, 3.4.2.3.3 and 3.9.6.2. In any other case `checkContentModels` rejects the xs:all in the xs:sequence
  const isOneAll = xsdVersion === "1.1" && [base, own].every(({ kind }) => kind === "all");
  if (isOneAll && base.min === own.min) return { ...own, parts: [...base.parts, ...own.parts] };
  return { kind: "sequence", node: own.node, min: 1, max: 1, parts: [base, own] };
};

/** Whether a type has mixed content without child elements: in 1.1 that is an empty xs:sequence, which no xs:all can extend. */
const isMixedSequence = (type: Type, definitions: Definitions): boolean =>
  definitions.xsdVersion === "1.1" && contentOf(type, definitions)?.kind === "mixed";

/** The content model of a type with what an extension inherits; undefined without child elements. */
export const contentModelOf = (type: Type, definitions: Definitions): Particle | undefined => {
  if (typeof type !== "object" || type.localName !== "complexType") return undefined;
  const node = ownParticle(type);
  const own = node && particleOf(node, definitions);
  const derivation = derivationOf(type);
  if (derivation?.localName !== "extension") return own;

  const baseType = definitions.baseOf(type);
  // Without a `namespace` the extension itself reads as the xs:any that xs:anyType has
  const base: Particle | undefined =
    baseType === "xs:anyType"
      ? { kind: "any", node: derivation, min: 0, max: Infinity, parts: [] }
      : contentModelOf(baseType, definitions);
  if (own && base) return extensionOf(base, own, definitions);
  if (own?.kind === "all" && isMixedSequence(baseType, definitions))
    return { kind: "sequence", node: own.node, min: 1, max: 1, parts: [own] };
  return own ?? base;
};
