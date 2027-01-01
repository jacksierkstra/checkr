import { ValidationError } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import {
  directChildElements,
  namespaceOfReference,
  targetNamespaceOf,
} from "@lib/xsd/utils/nodes.js";
import { BUILTIN_TYPE_NAMES, XSD_NAMESPACE, XSI_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { placeOf } from "@lib/xsd/utils/locations.js";
import { SchemaDocuments, isMissing } from "@lib/xsd/utils/notLoaded.js";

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

/** The attributes that XSD 1.1 declares itself, so they need no xs:import (Structures 1.1, 3.2.7 and 3.17.6.2). */
const XSI_ATTRIBUTES = new Set(["type", "nil", "schemaLocation", "noNamespaceSchemaLocation"]);

const namesIn = (node: Element, attribute: string): string[] =>
  node.getAttribute(attribute)?.match(/\S+/g) ?? [];

/**
 * The XSD elements below `node`, each declaration replaced as an xs:override asks. Not those in an xs:override itself, of
 * which some may replace nothing, nor the content of annotations: that is free text.
 */
export const schemaNodes = (node: Element, replacements?: Map<Element, Element>): Element[] =>
  directChildElements(node)
    .filter((child) => child.namespaceURI === XSD_NAMESPACE && child.localName !== "annotation")
    .map((child) => replacements?.get(child) ?? child)
    .flatMap((child) =>
      child.localName === "override" ? [child] : [child, ...schemaNodes(child, replacements)],
    );

/** The names of each kind, with the target namespace of the schema in front. */
type Declared = Map<Kind, Set<string>>;

const rootOf = (node: Element): Element => node.ownerDocument.documentElement;

/** Collects the names that `nodes` declare in `declared`, and reports each name that is there already. */
const declareNames = (
  nodes: Element[],
  kinds: Map<string, Kind>,
  declared: Declared,
): ValidationError[] => {
  const taken = new Set<string>();
  return nodes.flatMap((node): ValidationError[] => {
    const kind = kinds.get(node.localName);
    const [name] = namesIn(node, "name");
    if (!kind || !name) return [];
    const fullName = `${targetNamespaceOf(rootOf(node))} ${name}`;
    declared.set(kind, (declared.get(kind) ?? new Set<string>()).add(fullName));

    const label = kinds === CONSTRAINT_KINDS ? "identity constraint" : kind;
    const key = `${label} ${fullName}`;
    if (!taken.has(key)) {
      taken.add(key);
      return [];
    }
    return [
      {
        code: "SCHEMA_INVALID",
        message: `The schema${placeOf(node)} declares the ${label} "${name}" more than once.`,
        actual: name,
      },
    ];
  });
};

/** Reports every reference to something that does not exist, and every name that is declared twice. */
export const checkNames = (documents: SchemaDocuments, version: XsdVersion): ValidationError[] => {
  const { roots, unloaded, nodes, redefinitions, isResolved } = documents;
  const declared: Declared = new Map();
  const duplicates = [
    ...declareNames(
      redefinitions.globals.filter((node) => node.namespaceURI === XSD_NAMESPACE),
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
    if (prefix === "xml" && !isResolved) return true;
    const namespace = namespaceOfReference(prefix, node);
    if (prefix && !namespace) return false;
    if (
      namespace === XSD_NAMESPACE &&
      kind === "type" &&
      BUILTIN_TYPE_NAMES[version].has(localName)
    )
      return true;
    if (version === "1.1" && isResolved && namespace === XSI_NAMESPACE && kind === "attribute")
      return XSI_ATTRIBUTES.has(localName);
    const isDeclared = declared.get(kind)?.has(`${namespace} ${localName}`) ?? false;
    // `defaultAttributes` must name a loaded or imported group, unlike other references (ADR-034)
    const isStrict = namespace === DATATYPES_NAMESPACE || roots.includes(node);
    if (version === "1.1" && isStrict && !isDeclared) return unloaded.has(namespace);
    return !isMissing(documents, node, namespace, isDeclared);
  };

  const missing = [...roots, ...nodes].flatMap((node) =>
    (REFERENCES.get(node.localName) ?? []).flatMap(([attribute, kind]) =>
      namesIn(node, attribute)
        .filter((qname) => !exists(qname, kind, node))
        .map(
          (qname): ValidationError => ({
            code: "SCHEMA_INVALID",
            message: `The schema${placeOf(node)} refers to the ${kind} "${qname}", which does not exist.`,
            actual: qname,
          }),
        ),
    ),
  );
  return [...duplicates, ...missing];
};
