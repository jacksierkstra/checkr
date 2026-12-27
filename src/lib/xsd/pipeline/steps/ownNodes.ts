const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

export const directChildElements = (node: Element): Element[] =>
  Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

export const directXsdChildren = (node: Element, localName: string): Element[] =>
  directChildElements(node).filter(
    (child) => child.namespaceURI === XSD_NAMESPACE && child.localName === localName,
  );

/** The simpleType that defines `el`: `el` itself when it is a named type, else its direct child. */
export const ownSimpleType = (el: Element): Element | undefined =>
  el.localName === "simpleType" ? el : directXsdChildren(el, "simpleType")[0];

/**
 * The xs:list or xs:union that `simpleType` is, or that it restricts through an anonymous base type.
 * One inside a member or item type describes that type only.
 */
export const ownVariety = (simpleType: Element, variety: "list" | "union"): Element | undefined => {
  const own = directXsdChildren(simpleType, variety)[0];
  if (own) return own;
  const restriction = directXsdChildren(simpleType, "restriction")[0];
  const baseType = restriction && directXsdChildren(restriction, "simpleType")[0];
  return baseType && ownVariety(baseType, variety);
};
