import { XMLDocument } from "@lib/types/xml.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

export const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";
export const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

const TYPES_OF_10 = (
  "anyType anySimpleType string boolean decimal float double duration dateTime time date gYearMonth gYear " +
  "gMonthDay gDay gMonth hexBinary base64Binary anyURI QName NOTATION normalizedString token language NMTOKEN " +
  "NMTOKENS Name NCName ID IDREF IDREFS ENTITY ENTITIES integer nonPositiveInteger negativeInteger long int short " +
  "byte nonNegativeInteger unsignedLong unsignedInt unsignedShort unsignedByte positiveInteger"
).split(" ");

/** The built-in types of each version, by local name. */
export const BUILTIN_TYPE_NAMES: Record<XsdVersion, Set<string>> = {
  "1.0": new Set(TYPES_OF_10),
  "1.1": new Set([
    ...TYPES_OF_10,
    ...["anyAtomicType", "dateTimeStamp", "yearMonthDuration", "dayTimeDuration", "error"],
  ]),
};

const FACETS_OF_10 = (
  "minExclusive minInclusive maxExclusive maxInclusive totalDigits fractionDigits " +
  "length minLength maxLength enumeration whiteSpace pattern"
).split(" ");

/** The facets of each version that checkr supports. */
export const FACET_NAMES: Record<XsdVersion, Set<string>> = {
  "1.0": new Set(FACETS_OF_10),
  "1.1": new Set([...FACETS_OF_10, "explicitTimezone", "assertion"]),
};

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
