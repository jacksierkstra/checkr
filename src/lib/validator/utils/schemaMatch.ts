import { XSDAttribute, XSDElement, XSDElementName, XSDWildcard } from "@lib/types/xsd.js";
import { includesNamespace } from "@lib/xsd/utils/attributeWildcard.js";

const normalizeNamespace = (namespace: string | null | undefined): string | undefined =>
  namespace === null || namespace === undefined || namespace === "" ? undefined : namespace;

export const matchesSchemaElement = (node: Element, schema: XSDElementName): boolean => {
  const nodeName = (node.localName || node.tagName || "").toLowerCase();
  if (nodeName !== schema.name.toLowerCase()) return false;
  return normalizeNamespace(node.namespaceURI) === normalizeNamespace(schema.namespace);
};

/** Every element that a type declares, wherever it stands. */
export const declarationsOf = (parent: XSDElement): XSDElement[] => [
  ...(parent.children ?? []),
  ...(parent.choices ?? []).flatMap((choice) => choice.elements),
];

/** The first declaration in a type that matches a child, preferring one with the same case. Ignores its position. */
export const childDeclaration = (child: Element, parent: XSDElement): XSDElement | undefined => {
  const matching = declarationsOf(parent).filter((schema) => matchesSchemaElement(child, schema));
  return matching.find(({ name }) => name === child.localName) ?? matching[0];
};

/** Also true for a member of the element's substitution group, blocked or not: a blocked one has its own error. */
export const matchesWithSubstitutes = (node: Element, schema: XSDElement): boolean =>
  [schema, ...(schema.allowedSubstitutes ?? []), ...(schema.blockedSubstitutes ?? [])].some(
    (name) => matchesSchemaElement(node, name),
  );

/** The xs:any of a type that accept the namespace of a child. */
export const wildcardsFor = (child: Element, parent: XSDElement): XSDWildcard[] =>
  (parent.wildcards ?? []).filter(({ namespace }) =>
    includesNamespace(namespace, child.namespaceURI),
  );

export const matchesSchemaAttribute = (attr: Attr, schemaAttr: XSDAttribute): boolean => {
  const attrName = (attr.localName || attr.name || "").toLowerCase();
  if (attrName !== schemaAttr.name.toLowerCase()) return false;
  return normalizeNamespace(attr.namespaceURI) === normalizeNamespace(schemaAttr.namespace);
};

export const directChildElements = (node: Element): Element[] =>
  Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);
