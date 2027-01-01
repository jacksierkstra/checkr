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

const CHECKR_NAMESPACE = "urn:checkr";

/** What checkr noted on an xs:schema itself; null when there is nothing. */
export const noteOn = (root: Element, name: string): string | null =>
  root.getAttributeNS(CHECKR_NAMESPACE, name) || null;

export const setNote = (root: Element, name: string, value: string): void =>
  root.setAttributeNS(CHECKR_NAMESPACE, `checkr:${name}`, value);

/** Gives an included xs:schema without a target namespace that of the one that includes it (Structures 1.0, 4.2.1). */
export const adoptNamespace = (root: Element, namespace: string): void => {
  root.setAttribute("targetNamespace", namespace);
  setNote(root, "adopted", namespace);
};

/** The namespace of a prefix in a reference to a declaration. In an adopted xs:schema a name without one is in its target namespace. */
export const namespaceOfReference = (prefix: string, node: Element): string =>
  namespaceOfPrefix(prefix, node) ||
  (prefix ? "" : (noteOn(node.ownerDocument.documentElement, "adopted") ?? ""));

/** What the `targetNamespace` of a schema, or of a local declaration in XSD 1.1, says. */
export const targetNamespaceOf = (node: Element): string =>
  node.getAttribute("targetNamespace")?.trim() ?? "";
