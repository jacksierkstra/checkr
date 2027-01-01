import { ValidationError } from "@lib/types/validation.js";
import { contentOf, ownContent } from "@lib/xsd/checks/content.js";
import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  isTrue,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { placeOf } from "@lib/xsd/utils/locations.js";
import { directXsdChildren } from "@lib/xsd/utils/nodes.js";

/** The attribute that names what a simple type derives from, by the way it does. */
const BASE_ATTRIBUTES: Record<string, string> = {
  restriction: "base",
  list: "itemType",
  union: "memberTypes",
};

const nameOf = (type: Type): string =>
  (typeof type === "string" ? type : type?.getAttribute("name")) ?? "an anonymous type";

/** Whether a type is simple; a type that is not loaded may be. */
export const isSimple = (type: Type): boolean =>
  typeof type === "object" ? type.localName === "simpleType" : type !== "xs:anyType";

const ALL_METHODS = ["extension", "restriction", "list", "union"];

/** The types that only built-in ones derive from (Datatypes 1.1, 2.4.1 and 3.2). */
const isSpecial = (type: Type): boolean =>
  type === "xs:anySimpleType" || type === "xs:anyAtomicType";

/** The ways to derive from a declaration that its `final`, or else the `finalDefault` of the schema, forbids. */
const finalOf = (node: Type, definitions: Definitions): string[] => {
  if (typeof node !== "object") return node === "xs:error" ? ALL_METHODS : []; // Structures 1.1, 3.16.7.3
  const final = node.hasAttribute("final")
    ? tokensOf(node, "final")
    : tokensOf(definitions.rootOf(node), "finalDefault");
  return final.includes("#all") ? ALL_METHODS : final;
};

/** The xs:list or xs:union that a simple type is, or restricts. */
const varietyOf = (type: Type, definitions: Definitions): Element | undefined => {
  if (typeof type !== "object" || type.localName !== "simpleType") return undefined;
  const [variety] = childrenOf(type);
  return variety.localName === "restriction"
    ? varietyOf(definitions.baseOf(type), definitions)
    : variety;
};

/** Whether a type restricts another with facets, which a member type of a union would escape. */
const hasFacets = (type: Type, definitions: Definitions): boolean => {
  if (typeof type !== "object" || type.localName !== "simpleType") return false;
  const [variety] = childrenOf(type);
  if (variety.localName !== "restriction") return false;
  return (
    childrenOf(variety).some(({ localName }) => localName !== "simpleType") ||
    hasFacets(definitions.baseOf(type), definitions)
  );
};

/** The member types of a union, and those of each union that `isOpen` is true for. In 1.0 a union may contain itself. */
const membersOf = (
  type: Type,
  definitions: Definitions,
  isOpen: (union: Type) => boolean = () => true,
  seen = new Set<Type>(),
): Set<Type> => {
  const variety = varietyOf(type, definitions);
  if (variety?.localName !== "union" || seen.has(type) || !isOpen(type)) return seen;
  seen.add(type);
  for (const member of definitions.typesIn(variety, "memberTypes")) {
    membersOf(member, definitions, isOpen, seen);
    seen.add(member);
  }
  return seen;
};

const isList = (type: Type, definitions: Definitions): boolean =>
  varietyOf(type, definitions)?.localName === "list" ||
  (typeof type === "string" && /^xs:(NMTOKENS|IDREFS|ENTITIES)$/.test(type));

/**
 * Whether a type is the other one or derives from it, by none of the `excluded` methods (Structures 1.0, 3.4.6 and
 * 3.14.6). What is not loaded counts as fitting.
 */
export const isDerivedFrom = (
  type: Type,
  base: Type,
  definitions: Definitions,
  excluded: string[] = [],
): boolean => {
  // In 1.1 the facets of a union inside the union count as well (Structures 1.1, 3.16.6.3, 2.2.4.3)
  const members = membersOf(
    base,
    definitions,
    (union) =>
      (definitions.xsdVersion === "1.0" && union !== base) || !hasFacets(union, definitions),
  );
  if (base === undefined || members.has(undefined)) return true;
  for (let step = type; step !== "xs:anyType"; step = definitions.baseOf(step)) {
    if (step === undefined || step === base) return true;
    if (members.has(step)) return !excluded.includes("restriction");
    const derivation =
      typeof step === "object" && step.localName === "complexType" ? derivationOf(step) : undefined;
    if (excluded.includes(derivation?.localName ?? "restriction")) return false;
  }
  return base === "xs:anyType";
};

/** The simple type of the value of a type with simple content. */
const valueTypeOf = (type: Type, definitions: Definitions): Type => {
  if (typeof type !== "object" || type.localName === "simpleType") return type;
  const inline = directXsdChildren(derivationOf(type)!, "simpleType")[0];
  return inline ?? valueTypeOf(definitions.baseOf(type), definitions);
};

/** Reports a base, item or member type that is not simple, or whose `final` forbids the derivation. */
const checkSimple = (node: Element, definitions: Definitions): ValidationError[] => {
  const method = node.localName;
  const attribute = BASE_ATTRIBUTES[method];
  return definitions.typesIn(node, attribute).flatMap((type) => {
    const name = nameOf(type);
    // In 1.1 they cannot be an item or member type either (Structures 1.1, 3.16.6.2, 2.1 and 3.1)
    const mayBeSpecial = method !== "restriction" && definitions.xsdVersion === "1.0";
    if (!isSimple(type) || (isSpecial(type) && !mayBeSpecial))
      return [
        invalid(`"${name}"${placeOf(node)} cannot be the ${attribute} of a simple type.`, name),
      ];
    if (finalOf(type, definitions).includes(method))
      return [
        invalid(`"${name}"${placeOf(node)} is final: no ${method} can derive from it.`, name),
      ];
    const parts = [type, ...membersOf(type, definitions)];
    if (method === "list" && parts.some((part) => isList(part, definitions)))
      return [
        invalid(
          `"${name}"${placeOf(node)} is a list: a list cannot have it as its itemType.`,
          name,
        ),
      ];
    return [];
  });
};

/** Why the simple content of a type does not fit its base; undefined when it does. */
const simpleContentFault = (complexType: Element, definitions: Definitions): string | undefined => {
  const derivation = derivationOf(complexType)!;
  const base = definitions.baseOf(complexType);
  const content = contentOf(base, definitions);
  if (!content) return undefined;
  if (derivation.localName === "extension")
    return content.kind === "simple" ? undefined : "has no simple content";

  if (isSimple(base)) return "is a simple type, which only an extension can have as its base";
  const [inline] = directXsdChildren(derivation, "simpleType");
  if (content.kind === "simple") {
    const valueType = valueTypeOf(base, definitions);
    if (!inline && definitions.xsdVersion === "1.1" && isSpecial(valueType))
      return `has a value of type "${nameOf(valueType)}", which cannot be restricted`;
    const isNarrower = !inline || isDerivedFrom(inline, valueType, definitions);
    return isNarrower ? undefined : "has a value that the xs:simpleType does not derive from";
  }
  return inline && content.kind === "mixed" && content.isEmptiable
    ? undefined
    : "has no simple content";
};

/** The same for complex content. `checkRestrictions` checks whether the particles of a restriction fit. */
const complexContentFault = (complexType: Element, definitions: Definitions) => {
  const base = definitions.baseOf(complexType);
  if (isSimple(base) && base !== undefined) return "is a simple type";
  const content = contentOf(base, definitions);
  const own = ownContent(complexType, definitions);
  if (!content || base === "xs:anyType") return undefined;

  const isExtension = derivationOf(complexType)!.localName === "extension";
  const mayBeSimple = isExtension && own.kind === "empty" && definitions.xsdVersion === "1.0";
  if (content.kind === "simple" && !mayBeSimple) return "has simple content";
  if (isExtension) {
    const fits = own.kind === content.kind || [own.kind, content.kind].includes("empty");
    return fits ? undefined : "must be mixed in the same way";
  }
  if (own.kind === "mixed" && content.kind !== "mixed") return "is not mixed";
  return own.kind === "empty" && !content.isEmptiable ? "has required elements" : undefined;
};

/** Whether `mixed` is on a type and on its xs:complexContent, with another value (Structures 1.1, 3.4.3). */
const hasMixedConflict = (complexType: Element): boolean => {
  const given = [complexType, childrenOf(complexType)[0]].filter((n) => n.hasAttribute("mixed"));
  return given.length === 2 && isTrue(given[0], "mixed") !== isTrue(given[1], "mixed");
};

const checkComplex = (complexType: Element, definitions: Definitions): ValidationError[] => {
  const derivation = derivationOf(complexType);
  if (!derivation) return [];
  if (definitions.xsdVersion === "1.1" && hasMixedConflict(complexType))
    return [invalid(`"mixed" differs on ${tagOf(complexType)} and its content.`, "mixed")];
  const base = definitions.baseOf(complexType);
  const method = derivation.localName;
  const isFinal = finalOf(base, definitions).includes(method);
  const isSimpleContent = childrenOf(complexType)[0].localName === "simpleContent";
  const faultOf = isSimpleContent ? simpleContentFault : complexContentFault;
  const fault = isFinal
    ? `is final: no ${method} can derive from it`
    : faultOf(complexType, definitions);
  if (!fault) return [];
  const name = nameOf(base);
  return [invalid(`The base "${name}" of ${tagOf(derivation)} ${fault}.`, name)];
};

/** Reports each head of a substitution group whose type that of the member does not derive from. */
const checkSubstitution = (element: Element, definitions: Definitions): ValidationError[] => {
  const name = element.getAttribute("name") ?? "";
  return definitions
    .headsOf(element)
    .filter((head) => {
      const [type, headType] = [element, head].map((node) => definitions.typeOf(node));
      return !isDerivedFrom(type, headType, definitions, finalOf(head, definitions));
    })
    .map((head) =>
      invalid(
        `The type of ${tagOf(element)} does not derive from that of ${tagOf(head)}, or that is final.`,
        name,
      ),
    );
};

/** Structures 1.1, 3.3.3 and 3.3.6.1: only the last alternative is a default, and each type can take the place of the declared one. */
const checkAlternative = (node: Element, definitions: Definitions): ValidationError[] => {
  const element = node.parentNode as Element;
  const siblings = directXsdChildren(element, "alternative");
  if (!node.hasAttribute("test") && node !== siblings[siblings.length - 1])
    return [invalid(`${tagOf(node)} needs a "test", because it is not the last one.`, "test")];
  const type = definitions.typeOf(node);
  const declared = definitions.typeOf(element);
  if (
    type === "xs:error" ||
    isDerivedFrom(type, declared, definitions, definitions.blockedBy(element))
  )
    return [];
  const name = nameOf(type);
  return [
    invalid(
      `The type "${name}" of ${tagOf(node)} does not derive from that of ${tagOf(element)}, or that blocks it.`,
      name,
    ),
  ];
};

/** Reports each type that cannot derive from its base, or cannot take the place of that of an element or its substitution group. */
export const checkDerivations = (definitions: Definitions): ValidationError[] =>
  definitions.nodes.flatMap((node) => {
    switch (node.localName) {
      case "simpleType":
        return checkSimple(childrenOf(node)[0], definitions);
      case "complexType":
        return checkComplex(node, definitions);
      case "element":
        return checkSubstitution(node, definitions);
      case "alternative":
        return checkAlternative(node, definitions);
      default:
        return [];
    }
  });
