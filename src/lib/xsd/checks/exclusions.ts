import { ValidationError } from "@lib/types/validation.js";
import { Definitions, tokensOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import {
  NameTest,
  includesNamespace,
  namespaceConstraintOf,
} from "@lib/xsd/utils/attributeWildcard.js";
import { namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

const excludedNamespaces = (wildcard: Element, { targetNamespace }: Definitions): string[] =>
  tokensOf(wildcard, "notNamespace").map((token) => {
    if (token === "##local") return "";
    return token === "##targetNamespace" ? targetNamespace : token;
  });

const excludedNames = (wildcard: Element) =>
  tokensOf(wildcard, "notQName")
    .filter((token) => !token.startsWith("##"))
    .map((name) => {
      const [localName, prefix = ""] = name.split(":").reverse();
      return { name, localName, namespace: namespaceOfPrefix(prefix, wildcard) ?? "" };
    });

/**
 * What the `notNamespace` and `notQName` of a wildcard keep it from accepting; undefined without them. They are the only
 * parts of XSD 1.1 that are applied. `isSibling` tells which elements the content model around an xs:any declares.
 */
export const exclusionOf = (
  wildcard: Element,
  definitions: Definitions,
  isSibling: NameTest = () => false,
): NameTest | undefined => {
  const namespaces = excludedNamespaces(wildcard, definitions);
  const tokens = tokensOf(wildcard, "notQName");
  if (namespaces.length === 0 && tokens.length === 0) return undefined;

  const names = excludedNames(wildcard).map(
    ({ namespace, localName }) => `${namespace} ${localName}`,
  );
  const kind = wildcard.localName === "any" ? "element" : "attribute";
  return (namespace, localName) =>
    namespaces.includes(namespace) ||
    names.includes(`${namespace} ${localName}`) ||
    (tokens.includes("##defined") &&
      definitions.global(kind, namespace, localName) !== undefined) ||
    (tokens.includes("##definedSibling") && isSibling(namespace, localName));
};

/** Which elements an xs:any accepts. */
export const nameTestOf = (
  any: Element,
  definitions: Definitions,
  isSibling: NameTest,
): NameTest => {
  const constraint = namespaceConstraintOf(any);
  const excludes = exclusionOf(any, definitions, isSibling);
  return (namespace, localName) =>
    includesNamespace(constraint, namespace) && !excludes?.(namespace, localName);
};

/** Reports each name in a `notQName` that the wildcard does not allow anyway (Structures 1.1, 3.10.6.1). */
export const checkExclusions = (definitions: Definitions): ValidationError[] =>
  definitions.nodes
    .filter((node) => node.hasAttribute("notQName"))
    .flatMap((wildcard) => {
      const namespaces = excludedNamespaces(wildcard, definitions);
      const constraint = namespaceConstraintOf(wildcard);
      return excludedNames(wildcard)
        .filter(
          ({ namespace }) =>
            namespaces.includes(namespace) || !includesNamespace(constraint, namespace),
        )
        .map(({ name }) =>
          invalid(`"${name}" is in a namespace that ${tagOf(wildcard)} does not allow.`, name),
        );
    });
