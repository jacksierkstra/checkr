import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

export const directChildElements = (node: Element): Element[] =>
  Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

export const directXsdChildren = (node: Element, localName: string): Element[] =>
  directChildElements(node).filter(
    (child) => child.namespaceURI === XSD_NAMESPACE && child.localName === localName,
  );
