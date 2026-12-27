import { XSDAttribute, XSDElement } from "@lib/types/xsd.js";

const normalizeNamespace = (namespace: string | null | undefined): string | undefined =>
  namespace === null || namespace === undefined || namespace === "" ? undefined : namespace;

export const matchesSchemaElement = (node: Element, schema: XSDElement): boolean => {
  const nodeName = (node.localName || node.tagName || "").toLowerCase();
  if (nodeName !== schema.name.toLowerCase()) return false;
  return normalizeNamespace(node.namespaceURI) === normalizeNamespace(schema.namespace);
};

/** The first declaration in a type that matches a child, preferring one with the same case. Ignores its position. */
export const childDeclaration = (child: Element, parent: XSDElement): XSDElement | undefined => {
  const matching = [
    ...(parent.children ?? []),
    ...(parent.choices ?? []).flatMap((choice) => choice.elements),
  ].filter((schema) => matchesSchemaElement(child, schema));
  return matching.find(({ name }) => name === child.localName) ?? matching[0];
};

/** Also true for a member of the element's substitution group, blocked or not: a blocked one has its own error. */
export const matchesWithSubstitutes = (node: Element, schema: XSDElement): boolean => {
  if (matchesSchemaElement(node, schema)) return true;
  const nodeName = (node.localName || node.tagName || "").toLowerCase();
  return [...(schema.allowedSubstitutes ?? []), ...(schema.blockedSubstitutes ?? [])].some(
    (name) => name.toLowerCase() === nodeName,
  );
};

export const matchesSchemaAttribute = (attr: Attr, schemaAttr: XSDAttribute): boolean => {
  const attrName = (attr.localName || attr.name || "").toLowerCase();
  if (attrName !== schemaAttr.name.toLowerCase()) return false;
  return normalizeNamespace(attr.namespaceURI) === normalizeNamespace(schemaAttr.namespace);
};

export const directChildElements = (node: Element): Element[] =>
  Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);
