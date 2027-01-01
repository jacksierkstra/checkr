import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  isTrue,
  occursNever,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";

/** The content of a type (Structures 1.0, 3.4.2). Content of a type that is not loaded is undefined. */
export interface Content {
  kind: "empty" | "simple" | "elements" | "mixed";
  /** Whether an element without children fits. */
  isEmptiable: boolean;
}

const PARTICLES = ["group", "all", "choice", "sequence"];

const occursOptionally = (particle: Element): boolean =>
  Number(particle.getAttribute("minOccurs") ?? 1) === 0;

const isEmptiable = (particle: Element, definitions: Definitions): boolean => {
  if (occursOptionally(particle)) return true;
  const children = childrenOf(particle);
  const isPartEmptiable = (part: Element) => isEmptiable(part, definitions);
  switch (particle.localName) {
    case "group": {
      const group = definitions.find("group", particle);
      return !group || childrenOf(group).every(isPartEmptiable);
    }
    case "choice":
      return children.length === 0 || children.some(isPartEmptiable);
    case "all":
    case "sequence":
      return children.every(isPartEmptiable);
    default:
      return false;
  }
};

/** The particle that an xs:complexType, or the derivation in it, adds itself; undefined when that holds nothing. */
export const ownParticle = (complexType: Element) => {
  const particle = childrenOf(derivationOf(complexType) ?? complexType).find(({ localName }) =>
    PARTICLES.includes(localName),
  );
  const isAbsent =
    !particle ||
    occursNever(particle) ||
    (particle.localName !== "group" &&
      childrenOf(particle).length === 0 &&
      (particle.localName !== "choice" || occursOptionally(particle)));
  return isAbsent ? undefined : particle;
};

/** What an xs:complexType, or the derivation in it, adds itself. */
export const ownContent = (complexType: Element, definitions: Definitions): Content => {
  const holder = derivationOf(complexType) ?? complexType;
  const mixedOn = [holder.parentNode as Element, complexType].find((n) => n.hasAttribute("mixed"));
  const particle = ownParticle(complexType);
  const kind = mixedOn && isTrue(mixedOn, "mixed") ? "mixed" : particle ? "elements" : "empty";
  return { kind, isEmptiable: !particle || isEmptiable(particle, definitions) };
};

/** The content of a type with all that it inherits, without its own open content. */
const explicitContentOf = (type: Type, definitions: Definitions): Content | undefined => {
  if (type === undefined) return undefined;
  if (type === "xs:anyType") return { kind: "mixed", isEmptiable: true };
  if (typeof type === "string" || type.localName === "simpleType")
    return { kind: "simple", isEmptiable: false };
  if (childrenOf(type)[0]?.localName === "simpleContent")
    return { kind: "simple", isEmptiable: false };

  const own = ownContent(type, definitions);
  if (derivationOf(type)?.localName !== "extension") return own;
  const base = contentOf(definitions.baseOf(type), definitions);
  if (!base || own.kind === "empty") return base;
  return { kind: own.kind, isEmptiable: own.isEmptiable && base.isEmptiable };
};

/**
 * The xs:openContent of an xs:complexType, or the xs:defaultOpenContent that applies to it (Structures 1.1, 3.4.2.3.3);
 * undefined when it adds nothing.
 */
export const openContentNodeOf = (
  complexType: Element,
  definitions: Definitions,
): Element | undefined => {
  const isByDefault = (node: Element): boolean => {
    const kind = explicitContentOf(complexType, definitions)?.kind;
    return kind !== "simple" && (kind !== "empty" || isTrue(node, "appliesToEmpty"));
  };
  const own = childrenOf(derivationOf(complexType) ?? complexType).find(
    ({ localName }) => localName === "openContent",
  );
  if (own) return tokensOf(own, "mode")[0] === "none" ? undefined : own;
  const defaultOpenContent = definitions.defaultOpenContentAt(complexType);
  return defaultOpenContent && isByDefault(defaultOpenContent) ? defaultOpenContent : undefined;
};

/** The content of a type with all that it inherits. Empty content that is open can have child elements. */
export const contentOf = (type: Type, definitions: Definitions): Content | undefined => {
  const content = explicitContentOf(type, definitions);
  const isOpen =
    content?.kind === "empty" &&
    typeof type === "object" &&
    openContentNodeOf(type, definitions) !== undefined;
  return isOpen ? { kind: "elements", isEmptiable: true } : content;
};
