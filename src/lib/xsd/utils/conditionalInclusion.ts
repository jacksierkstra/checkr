import { ValidationError } from "@lib/types/validation.js";
import { XMLDocument } from "@lib/types/xml.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { BUILTIN_TYPE_NAMES, FACET_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { isValidBuiltinType, normalizeSpace } from "@lib/xsd/utils/builtinTypeCheck.js";
import { namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

const VERSIONING_NAMESPACE = "http://www.w3.org/2007/XMLSchema-versioning";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

interface Condition {
  isValue: (value: string, node: Element) => boolean;
  excludes: (value: string, node: Element, version: XsdVersion) => boolean;
}

const itemsOf = (value: string): string[] => value.match(/\S+/g) ?? [];

const isDecimal = (value: string): boolean =>
  isValidBuiltinType(normalizeSpace(value, "collapse"), "xs:decimal");

const areQNames = (value: string, node: Element): boolean =>
  itemsOf(value).every((qname) => {
    const [, prefix] = qname.split(":").reverse();
    return isValidBuiltinType(qname, "xs:QName") && (!prefix || !!namespaceOfPrefix(prefix, node));
  });

/** Tells for each name in a list whether `known` has it. Only names in the XSD namespace are known. */
const available = (names: string, known: Set<string>, node: Element): boolean[] =>
  itemsOf(names).map((qname) => {
    const [localName, prefix = ""] = qname.split(":").reverse();
    return known.has(localName) && node.lookupNamespaceURI(prefix) === XSD_NAMESPACE;
  });

/** The names that each version knows. */
type Known = Record<XsdVersion, Set<string>>;

const whenMissing = (known: Known): Condition => ({
  isValue: areQNames,
  excludes: (value, node, version) => available(value, known[version], node).includes(false),
});

const whenAllAvailable = (known: Known): Condition => ({
  isValue: areQNames,
  excludes: (value, node, version) => {
    const found = available(value, known[version], node);
    // By the rules of 1.1 an empty list excludes its element
    return !found.includes(false) && (found.length > 0 || version === "1.1");
  },
});

/** When an attribute of the versioning namespace excludes its element (XSD 1.1 Structures, 4.2.2). */
const CONDITIONS = new Map<string, Condition>([
  [
    "minVersion",
    { isValue: isDecimal, excludes: (value, _, version) => Number(value) > Number(version) },
  ],
  [
    "maxVersion",
    { isValue: isDecimal, excludes: (value, _, version) => Number(value) <= Number(version) },
  ],
  ["typeAvailable", whenMissing(BUILTIN_TYPE_NAMES)],
  ["typeUnavailable", whenAllAvailable(BUILTIN_TYPE_NAMES)],
  ["facetAvailable", whenMissing(FACET_NAMES)],
  ["facetUnavailable", whenAllAvailable(FACET_NAMES)],
]);

const conditionsOn = (node: Element) =>
  Array.from(node.attributes).flatMap(({ namespaceURI, localName, name, value }) => {
    const condition = namespaceURI === VERSIONING_NAMESPACE ? CONDITIONS.get(localName) : undefined;
    return condition ? [{ ...condition, name, value }] : [];
  });

/** An excluded xs:schema stays, with only its target namespace. */
const empty = (root: Element): void => {
  while (root.firstChild) root.removeChild(root.firstChild);
  for (const attribute of Array.from(root.attributes)) {
    if (attribute.name !== "targetNamespace" && attribute.namespaceURI !== XMLNS_NAMESPACE)
      root.removeAttributeNode(attribute);
  }
};

/**
 * Removes the elements that a schema marks, with `vc:` attributes, as not meant for a processor of this version. Returns
 * the `vc:` attributes with a wrong value: a mistake in XSD 1.1, while 1.0 does not know these attributes.
 */
export const removeExcludedNodes = (doc: XMLDocument, version: XsdVersion): ValidationError[] => {
  const is11 = version === "1.1";
  // Copied first: the list is live
  const nodes = Array.from(doc.getElementsByTagNameNS(is11 ? "*" : XSD_NAMESPACE, "*"));
  const errors = nodes.flatMap((node) =>
    conditionsOn(node)
      .filter(({ isValue, value }) => is11 && !isValue(value, node))
      .map(({ name, value }) =>
        invalid(`"${value}" is not a value for "${name}" on ${tagOf(node)}.`, value),
      ),
  );
  if (errors.length > 0) return errors;

  for (const node of nodes) {
    if (!conditionsOn(node).some(({ excludes, value }) => excludes(value, node, version))) continue;
    if (node !== doc.documentElement) node.parentNode?.removeChild(node);
    else if (is11) empty(node);
  }
  return [];
};
