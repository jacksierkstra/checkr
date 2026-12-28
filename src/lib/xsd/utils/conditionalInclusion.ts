import { XMLDocument } from "@lib/types/xml.js";
import { BUILTIN_TYPE_NAMES, FACET_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

const VERSIONING_NAMESPACE = "http://www.w3.org/2007/XMLSchema-versioning";
const XSD_VERSION = 1.0;

/** Tells for each name in a list whether `known` has it. Only names in the XSD namespace are known. */
const available = (names: string, known: Set<string>, node: Element): boolean[] =>
  (names.match(/\S+/g) ?? []).map((qname) => {
    const [localName, prefix = ""] = qname.split(":").reverse();
    return known.has(localName) && node.lookupNamespaceURI(prefix) === XSD_NAMESPACE;
  });

const allAvailable = (found: boolean[]): boolean => found.length > 0 && !found.includes(false);

/** When an attribute of the versioning namespace excludes its element (XSD 1.1 Structures, 4.2.2). */
const EXCLUDES = new Map<string, (value: string, node: Element) => boolean>([
  ["minVersion", (value) => Number(value) > XSD_VERSION],
  ["maxVersion", (value) => Number(value) <= XSD_VERSION],
  ["typeAvailable", (value, node) => available(value, BUILTIN_TYPE_NAMES, node).includes(false)],
  ["typeUnavailable", (value, node) => allAvailable(available(value, BUILTIN_TYPE_NAMES, node))],
  ["facetAvailable", (value, node) => available(value, FACET_NAMES, node).includes(false)],
  ["facetUnavailable", (value, node) => allAvailable(available(value, FACET_NAMES, node))],
]);

/** Removes the elements that a schema marks, with `vc:` attributes, as not meant for an XSD 1.0 processor. */
export const removeExcludedNodes = (doc: XMLDocument): void => {
  // Copied first: the list is live
  for (const node of Array.from(doc.getElementsByTagNameNS(XSD_NAMESPACE, "*"))) {
    const isExcluded = Array.from(node.attributes).some(
      ({ namespaceURI, localName, value }) =>
        namespaceURI === VERSIONING_NAMESPACE && EXCLUDES.get(localName)?.(value, node),
    );
    if (isExcluded && node !== doc.documentElement) node.parentNode?.removeChild(node);
  }
};
