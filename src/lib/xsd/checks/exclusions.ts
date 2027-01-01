import { ValidationError } from "@lib/types/validation.js";
import { Definitions, localNameOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import {
  ANY_NAME,
  Exclusions,
  NO_EXCLUSIONS,
  NameConstraint,
  NameTest,
  includesNamespace,
  namespaceConstraintOf,
} from "@lib/xsd/utils/attributeWildcard.js";
import { namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

const excludedNamespaces = (wildcard: Element, definitions: Definitions): string[] =>
  tokensOf(wildcard, "notNamespace").map((token) => {
    if (token === "##local") return "";
    return token === "##targetNamespace" ? definitions.targetNamespaceAt(wildcard) : token;
  });

const excludedNames = (wildcard: Element) =>
  tokensOf(wildcard, "notQName")
    .filter((token) => !token.startsWith("##"))
    .map((name) => {
      const [localName, prefix = ""] = name.split(":").reverse();
      const namespace = namespaceOfPrefix(prefix, wildcard);
      return {
        name,
        localName,
        namespace: namespace ?? "",
        isBound: !prefix || namespace !== null,
      };
    });

/** What the `notNamespace` and `notQName` of a wildcard keep it from allowing. */
const exclusionsOf = (
  wildcard: Element,
  definitions: Definitions,
  isSibling: NameTest,
): Exclusions => {
  const tokens = tokensOf(wildcard, "notQName");
  const kind = wildcard.localName === "any" ? "element" : "attribute";
  const isDefined: NameTest = (namespace, localName) =>
    definitions.global(kind, namespace, localName) !== undefined;
  const hasDefined = tokens.includes("##defined");
  // 1.0 has no union of wildcards that leaves out the keyword, so there it stands for the names themselves
  const isListed = hasDefined && definitions.xsdVersion === "1.0";
  const globals = definitions.nodes
    .filter((node) => isListed && node.localName === kind && definitions.isGlobal(node))
    .map((node) => ({
      namespace: definitions.targetNamespaceAt(node),
      localName: localNameOf(node),
    }));
  return {
    namespaces: excludedNamespaces(wildcard, definitions),
    names: [...excludedNames(wildcard), ...globals],
    isDefined: hasDefined && !isListed ? isDefined : undefined,
    isSibling: tokens.includes("##definedSibling") ? isSibling : undefined,
  };
};

/**
 * Which names a wildcard allows. `isSibling` tells which elements the content model around an xs:any declares; it is
 * not needed to compare wildcards.
 */
export const constraintOf = (
  wildcard: Element,
  definitions: Definitions,
  isSibling: NameTest = () => false,
): NameConstraint => ({
  namespaces: namespaceConstraintOf(wildcard),
  excludes: exclusionsOf(wildcard, definitions, isSibling),
});

/** The part of a constraint that counts when a restriction is compared with its base: in 1.0 not what it excludes. */
export const comparedPart = (
  constraint: NameConstraint | undefined,
  { xsdVersion }: Definitions,
): NameConstraint =>
  xsdVersion === "1.1" ? (constraint ?? ANY_NAME) : { ...constraint, excludes: NO_EXCLUSIONS };

/** Reports each name in a `notQName` that the wildcard does not allow anyway (Structures 1.1, 3.10.6.1), or with an undeclared prefix. */
export const checkExclusions = (definitions: Definitions): ValidationError[] =>
  definitions.nodes
    .filter((node) => node.hasAttribute("notQName"))
    .flatMap((wildcard) => {
      const namespaces = excludedNamespaces(wildcard, definitions);
      const constraint = namespaceConstraintOf(wildcard);
      const names = excludedNames(wildcard);
      const unbound = names.filter(({ isBound }) => !isBound && definitions.xsdVersion === "1.1");
      if (unbound.length > 0)
        return unbound.map(({ name }) =>
          invalid(`The prefix of "${name}" on ${tagOf(wildcard)} is not declared.`, name),
        );
      return names
        .filter(
          ({ namespace }) =>
            namespaces.includes(namespace) || !includesNamespace(constraint, namespace),
        )
        .map(({ name }) =>
          invalid(`"${name}" is in a namespace that ${tagOf(wildcard)} does not allow.`, name),
        );
    });
