import { Definitions, tokensOf } from "@lib/xsd/checks/definitions.js";
import { NameTest } from "@lib/xsd/utils/attributeWildcard.js";

/**
 * What the `notNamespace` and `notQName` of a wildcard keep it from accepting; undefined without them. They are the only
 * parts of XSD 1.1 that are applied. `isSibling` tells which elements the content model around an xs:any declares.
 */
export const exclusionOf = (
  wildcard: Element,
  definitions: Definitions,
  isSibling: NameTest = () => false,
): NameTest | undefined => {
  const namespaces = tokensOf(wildcard, "notNamespace").map((token) => {
    if (token === "##local") return "";
    return token === "##targetNamespace" ? definitions.targetNamespace : token;
  });
  const tokens = tokensOf(wildcard, "notQName");
  if (namespaces.length === 0 && tokens.length === 0) return undefined;

  const names = tokens
    .filter((token) => !token.startsWith("##"))
    .map((qname) => {
      const [localName, prefix = ""] = qname.split(":").reverse();
      return `${wildcard.lookupNamespaceURI(prefix) ?? ""} ${localName}`;
    });
  const kind = wildcard.localName === "any" ? "element" : "attribute";
  return (namespace, localName) =>
    namespaces.includes(namespace) ||
    names.includes(`${namespace} ${localName}`) ||
    (tokens.includes("##defined") &&
      definitions.global(kind, namespace, localName) !== undefined) ||
    (tokens.includes("##definedSibling") && isSibling(namespace, localName));
};
