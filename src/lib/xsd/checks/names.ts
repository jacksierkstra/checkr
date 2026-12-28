import { ValidationError } from "@lib/types/validation.js";
import { directChildElements } from "@lib/xsd/pipeline/steps/ownNodes.js";
import { BUILTIN_TYPE_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

/** What a name can stand for. Each kind has its own names; a keyref shares them with the keys, but no `refer` finds it. */
type Kind =
  | "type"
  | "element"
  | "attribute"
  | "group"
  | "attribute group"
  | "notation"
  | "key"
  | "keyref";

const GLOBAL_KINDS = new Map<string, Kind>([
  ["simpleType", "type"],
  ["complexType", "type"],
  ["element", "element"],
  ["attribute", "attribute"],
  ["group", "group"],
  ["attributeGroup", "attribute group"],
  ["notation", "notation"],
]);

const CONSTRAINT_KINDS = new Map<string, Kind>([
  ["key", "key"],
  ["unique", "key"],
  ["keyref", "keyref"],
]);

/** The attributes that refer to a declaration, by the element that they are on. */
const REFERENCES = new Map<string, [attribute: string, kind: Kind][]>([
  [
    "element",
    [
      ["type", "type"],
      ["ref", "element"],
      ["substitutionGroup", "element"],
    ],
  ],
  [
    "attribute",
    [
      ["type", "type"],
      ["ref", "attribute"],
    ],
  ],
  ["restriction", [["base", "type"]]],
  ["extension", [["base", "type"]]],
  ["list", [["itemType", "type"]]],
  ["union", [["memberTypes", "type"]]],
  ["group", [["ref", "group"]]],
  ["attributeGroup", [["ref", "attribute group"]]],
  ["keyref", [["refer", "key"]]],
]);

const namesIn = (node: Element, attribute: string): string[] =>
  node.getAttribute(attribute)?.match(/\S+/g) ?? [];

/** The XSD elements below `node`, without the content of annotations: that is free text. */
export const schemaNodes = (node: Element): Element[] =>
  directChildElements(node)
    .filter((child) => child.namespaceURI === XSD_NAMESPACE && child.localName !== "annotation")
    .flatMap((child) => [child, ...schemaNodes(child)]);

/** The namespaces of which this document has every declaration. Other documents are not loaded (ADR-009). */
export const knownNamespaces = (root: Element, targetNamespace: string): Set<string> => {
  const known = new Set([targetNamespace, "", XSD_NAMESPACE]);
  for (const node of directChildElements(root)) {
    if (node.namespaceURI !== XSD_NAMESPACE) continue;
    if (node.localName === "import") known.delete(node.getAttribute("namespace") ?? "");
    if (node.localName === "include" || node.localName === "redefine")
      known.delete(targetNamespace);
  }
  return known;
};

/** Collects the names that `nodes` declare in `declared`, and reports each name that is there already. */
const declareNames = (
  nodes: Element[],
  kinds: Map<string, Kind>,
  declared: Map<Kind, Set<string>>,
): ValidationError[] => {
  const taken = new Set<string>();
  return nodes.flatMap((node): ValidationError[] => {
    const kind = kinds.get(node.localName);
    const [name] = namesIn(node, "name");
    if (!kind || !name) return [];
    declared.set(kind, (declared.get(kind) ?? new Set<string>()).add(name));

    const label = kinds === CONSTRAINT_KINDS ? "identity constraint" : kind;
    const key = `${label} ${name}`;
    if (!taken.has(key)) {
      taken.add(key);
      return [];
    }
    return [
      {
        code: "SCHEMA_INVALID",
        message: `The schema declares the ${label} "${name}" more than once.`,
        actual: name,
      },
    ];
  });
};

/** Reports every reference to something that does not exist, and every name that is declared twice. */
export const checkNames = (root: Element): ValidationError[] => {
  const targetNamespace = root.getAttribute("targetNamespace") ?? "";
  const known = knownNamespaces(root, targetNamespace);
  const nodes = schemaNodes(root);
  const declared = new Map<Kind, Set<string>>();
  const duplicates = [
    ...declareNames(
      directChildElements(root).filter((node) => node.namespaceURI === XSD_NAMESPACE),
      GLOBAL_KINDS,
      declared,
    ),
    ...declareNames(nodes, CONSTRAINT_KINDS, declared),
  ];

  const exists = (qname: string, kind: Kind, node: Element): boolean => {
    const [localName, prefix = ""] = qname.split(":").reverse();
    if (prefix === "xml") return true; // Bound without a declaration, and never the target namespace
    const namespace = node.lookupNamespaceURI(prefix) ?? "";
    if (prefix && !namespace) return false;
    if (!known.has(namespace)) return true;
    if (namespace === XSD_NAMESPACE && kind === "type" && BUILTIN_TYPE_NAMES.has(localName))
      return true;
    return namespace === targetNamespace && (declared.get(kind)?.has(localName) ?? false);
  };

  const missing = nodes.flatMap((node) =>
    (REFERENCES.get(node.localName) ?? []).flatMap(([attribute, kind]) =>
      namesIn(node, attribute)
        .filter((qname) => !exists(qname, kind, node))
        .map(
          (qname): ValidationError => ({
            code: "SCHEMA_INVALID",
            message: `The schema refers to the ${kind} "${qname}", which does not exist.`,
            actual: qname,
          }),
        ),
    ),
  );
  return [...duplicates, ...missing];
};
