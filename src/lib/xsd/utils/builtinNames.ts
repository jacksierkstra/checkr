import { XMLDocument } from "@lib/types/xml.js";

export const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

/** The attributes of a schema that name a type. */
const TYPE_ATTRIBUTES = ["type", "base", "itemType", "memberTypes"];

/** Any prefix may stand for the XSD namespace, and `xs` may stand for another one. */
const withXsPrefix = (qname: string, node: Element): string => {
  const [localName, prefix = ""] = qname.split(":").reverse();
  const namespace = node.lookupNamespaceURI(prefix);
  if (namespace === XSD_NAMESPACE) return `xs:${localName}`;
  return namespace && prefix === "xs" ? localName : qname;
};

/** Rewrites the type names in a parsed schema, so that `xs:` marks the built-in types and nothing else. */
export const normalizeBuiltinNames = (doc: XMLDocument): void => {
  // Copied first: the list is live, and xmldom builds it again after each change
  for (const node of Array.from(doc.getElementsByTagNameNS(XSD_NAMESPACE, "*"))) {
    for (const attribute of TYPE_ATTRIBUTES) {
      const names = node.getAttribute(attribute);
      if (!names) continue;
      node.setAttribute(
        attribute,
        names.replace(/\S+/g, (name) => withXsPrefix(name, node)),
      );
    }
  }
};
