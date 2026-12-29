import { Definitions } from "@lib/xsd/checks/definitions.js";
import { isSimple } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { isSame } from "@lib/xsd/checks/simpleType.js";

/** The fixed value of an attribute or element, or else of the global one that it refers to. */
export const fixedValueOf = (node: Element, definitions: Definitions): string | undefined => {
  const declaration = node.hasAttribute("default")
    ? undefined
    : definitions.find(node.localName as "attribute" | "element", node);
  return (node.getAttributeNode("fixed") ?? declaration?.getAttributeNode("fixed"))?.value;
};

/** Whether a declaration has the fixed value of the original, when that has one. */
export const keepsFixedValue = (
  node: Element,
  original: Element,
  definitions: Definitions,
  simpleTypes: SimpleTypes,
): boolean => {
  const [own, fixed] = [node, original].map((n) => fixedValueOf(n, definitions));
  if (fixed === undefined) return true;
  if (own === undefined) return false;
  const type = definitions.typeOf(original);
  const simpleType = simpleTypes.typeOf(type);
  // Mixed content is compared as text; a simple type that is not loaded counts as fitting
  return (!simpleType && isSimple(type)) || isSame(simpleType, own, fixed);
};
