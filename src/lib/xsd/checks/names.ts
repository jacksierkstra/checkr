import { ValidationError } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { directChildElements, targetNamespaceOf } from "@lib/xsd/utils/nodes.js";
import { BUILTIN_TYPE_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { mustDeclare, unloadedNamespaces } from "@lib/xsd/utils/notLoaded.js";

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
  ["schema", [["defaultAttributes", "attribute group"]]],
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
  ["alternative", [["type", "type"]]],
  ["restriction", [["base", "type"]]],
  ["extension", [["base", "type"]]],
  ["list", [["itemType", "type"]]],
  ["union", [["memberTypes", "type"]]],
  ["group", [["ref", "group"]]],
  ["attributeGroup", [["ref", "attribute group"]]],
  // `checkIdentityConstraints` tells an xs:key from an xs:unique
  ["key", [["ref", "key"]]],
  ["unique", [["ref", "key"]]],
  [
    "keyref",
    [
      ["refer", "key"],
      ["ref", "keyref"],
    ],
  ],
]);

/** XSD 1.0 has the built-in types in this namespace as well (Datatypes 1.0, 3.1). In 1.1 that is an error. */
const DATATYPES_NAMESPACE = "http://www.w3.org/2001/XMLSchema-datatypes";

const namesIn = (node: Element, attribute: string): string[] =>
  node.getAttribute(attribute)?.match(/\S+/g) ?? [];

/** The XSD elements below `node`, without the content of annotations: that is free text. */
export const schemaNodes = (node: Element): Element[] =>
  directChildElements(node)
    .filter((child) => child.namespaceURI === XSD_NAMESPACE && child.localName !== "annotation")
    .flatMap((child) => [child, ...schemaNodes(child)]);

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
export const checkNames = (root: Element, version: XsdVersion): ValidationError[] => {
  const targetNamespace = targetNamespaceOf(root);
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
    // In 1.0 these references are a mistake themselves
    if (
      version === "1.0" &&
      (kind === "keyref" || /^(alternative|schema|key|unique)$/.test(node.localName))
    )
      return true;
    const [localName, prefix = ""] = qname.split(":").reverse();
    if (prefix === "xml") return true; // Bound without a declaration, and never the target namespace
    const namespace = node.lookupNamespaceURI(prefix) ?? "";
    if (prefix && !namespace) return false;
    if (
      namespace === XSD_NAMESPACE &&
      kind === "type" &&
      BUILTIN_TYPE_NAMES[version].has(localName)
    )
      return true;
    if (namespace === targetNamespace && declared.get(kind)?.has(localName)) return true;
    // `defaultAttributes` must name a loaded or imported group, unlike other references (ADR-034)
    if (version === "1.1" && (namespace === DATATYPES_NAMESPACE || node === root))
      return unloadedNamespaces(root).has(namespace);
    return !mustDeclare(root, namespace);
  };

  const missing = [root, ...nodes].flatMap((node) =>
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
