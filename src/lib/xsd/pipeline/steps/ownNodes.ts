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
