import { ValidationError } from "@lib/types/validation.js";
import { Definitions, childrenOf, occursNever } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directXsdChildren } from "@lib/xsd/pipeline/steps/ownNodes.js";

/** The group references in a model group, without those in the elements that it holds. */
const groupReferences = (node: Element): Element[] => {
  if (node.localName === "element" || occursNever(node)) return [];
  if (node.localName === "group" && node.hasAttribute("ref")) return [node];
  return childrenOf(node).flatMap(groupReferences);
};

/** The nodes that a global declaration may not lead back to itself through. */
const nextOf = (node: Element, definitions: Definitions): (Element | undefined)[] => {
  switch (node.localName) {
    case "simpleType":
    case "complexType": {
      const base = definitions.baseOf(node);
      return typeof base === "string" ? [] : [base];
    }
    case "element":
      return [definitions.find("element", node, "substitutionGroup")];
    case "group":
      return groupReferences(node).map((ref) => definitions.find("group", ref));
    case "attributeGroup":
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

  return childrenOf(definitions.root)
    .filter(leadsToItself)
    .map((node) =>
      invalid(
        `${tagOf(node)} refers to itself, directly or through others.`,
        node.getAttribute("name") ?? "",
      ),
    );
};
