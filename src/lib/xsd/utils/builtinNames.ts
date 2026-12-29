import { XMLDocument } from "@lib/types/xml.js";

export const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

/** The types of XSD 1.0, by local name. */
export const BUILTIN_TYPE_NAMES = new Set(
  (
    "anyType anySimpleType string boolean decimal float double duration dateTime time date gYearMonth gYear " +
    "gMonthDay gDay gMonth hexBinary base64Binary anyURI QName NOTATION normalizedString token language NMTOKEN " +
    "NMTOKENS Name NCName ID IDREF IDREFS ENTITY ENTITIES integer nonPositiveInteger negativeInteger long int short " +
    "byte nonNegativeInteger unsignedLong unsignedInt unsignedShort unsignedByte positiveInteger"
  ).split(" "),
);

/** The facets of XSD 1.0. */
export const FACET_NAMES = new Set(
  (
    "minExclusive minInclusive maxExclusive maxInclusive totalDigits fractionDigits " +
    "length minLength maxLength enumeration whiteSpace pattern"
  ).split(" "),
);

/** The attributes of a schema that name a type. */
const TYPE_ATTRIBUTES = ["type", "base", "itemType", "memberTypes"];

const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

/** Replaces `xs` where that stands for another namespace than that of XSD. */
const OWN_PREFIX = "_xs";

/** Any prefix may stand for the XSD namespace, and `xs` may stand for another one. */
const withXsPrefix = (qname: string, node: Element): string => {
  const [localName, prefix = ""] = qname.split(":").reverse();
  const namespace = node.lookupNamespaceURI(prefix);
  if (namespace === XSD_NAMESPACE) return `xs:${localName}`;
  if (!namespace || prefix !== "xs") return qname;
  node.setAttributeNS(XMLNS_NAMESPACE, `xmlns:${OWN_PREFIX}`, namespace);
  return `${OWN_PREFIX}:${localName}`;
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
