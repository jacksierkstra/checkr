import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

export const directChildElements = (node: Element): Element[] =>
  Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

export const directXsdChildren = (node: Element, localName: string): Element[] =>
  directChildElements(node).filter(
    (child) => child.namespaceURI === XSD_NAMESPACE && child.localName === localName,
  );

/** The key by which a schema and a document have the same name. */
export const nameKey = (node: Element | Attr): string =>
  `${node.namespaceURI ?? ""} ${node.localName}`;

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

/** The namespace of a prefix at a node. The prefix xml needs no declaration, and the DOM then does not know it. */
export const namespaceOfPrefix = (prefix: string, node: Element): string | null =>
  prefix === "xml" ? XML_NAMESPACE : node.lookupNamespaceURI(prefix);

/** What the `targetNamespace` of a schema, or of a local declaration in XSD 1.1, says. */
export const targetNamespaceOf = (node: Element): string =>
  node.getAttribute("targetNamespace")?.trim() ?? "";
