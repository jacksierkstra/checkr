import { ValidationError } from "@lib/types/validation.js";
import { Definitions, Type, childrenOf, occursNever } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directXsdChildren } from "@lib/xsd/utils/nodes.js";

/** The group references in a model group, without those in the elements that it holds. */
const groupReferences = (node: Element): Element[] => {
  if (node.localName === "element" || occursNever(node)) return [];
  if (node.localName === "group" && node.hasAttribute("ref")) return [node];
  return childrenOf(node).flatMap(groupReferences);
};

/** What a simple type is made of: in 1.1 a union may not contain itself either (Datatypes 1.1, 2.4.1.3). */
const partsOf = (type: Element, definitions: Definitions): Type[] => {
  if (type.localName !== "simpleType" || definitions.xsdVersion === "1.0") return [];
  const [variety] = childrenOf(type);
  return ["itemType", "memberTypes"].flatMap((name) => definitions.typesIn(variety, name));
};

/** The nodes that a global declaration may not lead back to itself through. */
const nextOf = (node: Element, definitions: Definitions): (Element | undefined)[] => {
  switch (node.localName) {
    case "simpleType":
    case "complexType":
      return [definitions.baseOf(node), ...partsOf(node, definitions)].filter(
        (type) => typeof type !== "string",
      );
    case "element":
      return definitions.headsOf(node);
    case "group":
      return groupReferences(node).map((ref) => definitions.find("group", ref));
    case "attributeGroup":
      if (definitions.xsdVersion === "1.1") return []; // `AttributeUses` reads the circle (Structures 1.1, 3.6.2.2)
      return directXsdChildren(node, "attributeGroup").map((ref) =>
        definitions.find("attributeGroup", ref),
      );
    default:
      return [];
  }
};

/**
 * Reports each type that derives from itself, each circular substitution group, and each group that contains
 * itself with no element in between. The other checks follow these references, and rely on it that they end.
 */
export const checkCycles = (definitions: Definitions): ValidationError[] => {
  const leadsToItself = (start: Element): boolean => {
    const seen = new Set<Element>();
    const pending = nextOf(start, definitions);
    while (pending.length > 0) {
      const node = pending.pop();
      if (node === start) return true;
      if (!node || seen.has(node)) continue;
      seen.add(node);
      pending.push(...nextOf(node, definitions));
    }
    return false;
  };

  return definitions.documents.roots
    .flatMap(childrenOf)
    .filter(leadsToItself)
    .map((node) =>
      invalid(
        `${tagOf(node)} refers to itself, directly or through others.`,
        node.getAttribute("name") ?? "",
      ),
    );
};
