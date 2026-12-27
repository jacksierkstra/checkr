import { XSDElement } from "@lib/types/xsd.js";
import { directChildElements } from "@lib/validator/utils/schemaMatch.js";

const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

/** Whether the element says it is empty on purpose, so that its type and its default do not apply. */
export function isNil(node: Element): boolean {
  return (
    node.getAttributeNS(XSI_NAMESPACE, "nil") === "true" || node.getAttribute("xsi:nil") === "true"
  );
}

/** The text of an element. An empty one has its `default` or `fixed` as value (Structures 1.0, 3.3.4). */
export function elementValue(node: Element, schema?: XSDElement): string {
  const text = node.textContent ?? "";
  if (text || isNil(node) || directChildElements(node).length > 0) return text;
  return schema?.default ?? schema?.fixed ?? "";
}
