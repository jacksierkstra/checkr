import { ValidationError } from "@lib/types/validation.js";
import { childrenOf, derivationOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import {
  directChildElements,
  directXsdChildren,
  namespaceOfReference,
  targetNamespaceOf,
} from "@lib/xsd/utils/nodes.js";
import { INCLUSIONS, Redefinitions } from "@lib/xsd/utils/notLoaded.js";

export interface Inclusions {
  roots: Element[];
  /** The xs:schema that each of the elements that ask for one gives. */
  targets: Map<Element, Element>;
  /** What stands in the place of each declaration that an xs:override replaces. */
  replacements: Map<Element, Element>;
  /** The namespaces of which a part is not loaded. */
  unloaded: Set<string>;
}

const keyOf = (node: Element): string =>
  `${node.localName.replace(/^(simple|complex)Type$/, "type")} ${tokensOf(node, "name")[0]}`;

/** The references to groups in a model group, without those in the elements that it holds. */
const groupsIn = (node: Element): Element[] =>
  childrenOf(node).flatMap((child) => {
    if (child.localName === "element") return [];
    return child.localName === "group" ? [child] : groupsIn(child);
  });

/** The nodes in a redefinition that refer to its own name, and so to the original. */
const selfReferencesOf = (node: Element): Element[] => {
  const isSelf = (attribute: string) => (reference: Element | undefined) => {
    const [qname] = reference ? tokensOf(reference, attribute) : [];
    if (!qname) return false;
    const [localName, prefix = ""] = qname.split(":").reverse();
    return (
      localName === tokensOf(node, "name")[0] &&
      namespaceOfReference(prefix, node) === targetNamespaceOf(node.ownerDocument.documentElement)
    );
  };
  switch (node.localName) {
    case "simpleType":
      return directXsdChildren(node, "restriction").filter(isSelf("base"));
    case "complexType":
      return [derivationOf(node)].filter((found) => found !== undefined).filter(isSelf("base"));
    case "group":
      return groupsIn(node).filter(isSelf("ref"));
    default:
      return directXsdChildren(node, "attributeGroup").filter(isSelf("ref"));
  }
};

/** Structures 1.0, 4.2.2: Redefinition Constraints and Semantics, clauses 5 to 7, without those on what a group allows. */
const faultOf = (node: Element, references: Element[]): string | undefined => {
  if (node.localName.endsWith("Type"))
    return references.length === 1 ? undefined : "must derive from the type with its own name";
  if (references.length > 1) return "refers to itself more than once";
  const isOnce = references.every((reference) =>
    ["minOccurs", "maxOccurs"].every((name) => Number(reference.getAttribute(name) ?? 1) === 1),
  );
  return isOnce ? undefined : "must have itself exactly once";
};

/** Where the declarations of a schema are, each replaced as an xs:override asks. */
const placesIn = ({ targets, replacements }: Inclusions) => {
  const inPlace = (node: Element): Element => replacements.get(node) ?? node;
  const places = new Map([...replacements].map(([node, replacement]) => [replacement, node]));
  /** The xs:schema or xs:redefine that a declaration is in. */
  const holderOf = (node: Element) => (places.get(node) ?? node).parentNode as Element;
  const isRedefinition = (node: Element): boolean => holderOf(node).localName === "redefine";
  const redefinitionsIn = (root: Element): Element[] =>
    directXsdChildren(root, "redefine").flatMap(childrenOf).map(inPlace);
  const globalsIn = (root: Element): Element[] => [
    ...directChildElements(root).map(inPlace),
    ...redefinitionsIn(root),
  ];

  /** What an xs:schema and those that it includes declare under a key. */
  const declaredIn = (root: Element, key: string, seen = new Set<Element>()): Element[] => {
    if (seen.has(root)) return [];
    seen.add(root);
    const inclusions = INCLUSIONS.flatMap((name) => directXsdChildren(root, name));
    return [
      ...globalsIn(root).filter((node) => keyOf(node) === key),
      ...inclusions.flatMap((node) => declaredIn(targets.get(node) ?? root, key, seen)),
    ];
  };

  /** The definitions with the key of a redefinition in the schema that it redefines. */
  const candidatesFor = (node: Element): Element[] => {
    const root = targets.get(holderOf(node));
    return root ? declaredIn(root, keyOf(node)) : [];
  };

  return { isRedefinition, redefinitionsIn, globalsIn, candidatesFor };
};

export const findRedefinitions = (
  inclusions: Inclusions,
): { redefinitions: Redefinitions; errors: ValidationError[] } => {
  const { roots, unloaded } = inclusions;
  const { isRedefinition, redefinitionsIn, globalsIn, candidatesFor } = placesIn(inclusions);

  const replaced = new Map<Element, Element | undefined>();
  /** What a redefinition replaces. That can be a redefinition in the other schema. */
  const originalOf = (node: Element): Element | undefined => {
    if (replaced.has(node)) return replaced.get(node);
    replaced.set(node, undefined); // Ends a circle, which `faultIn` reports
    const found = candidatesFor(node);
    const older = new Set(found.filter(isRedefinition).map(originalOf));
    const original = found.find((other) => !older.has(other));
    replaced.set(node, original);
    return original;
  };

  const faultIn = (node: Element, original?: Element): string | undefined => {
    const isReplacedBy = (other: Element) =>
      other !== node && isRedefinition(other) && candidatesFor(other).includes(node);
    if (candidatesFor(node).some(isReplacedBy)) return "redefines itself, through another schema";
    const namespace = targetNamespaceOf(node.ownerDocument.documentElement);
    return original || unloaded.has(namespace) ? undefined : "redefines what does not exist";
  };

  const errors: ValidationError[] = [];
  const originals = new Map<Element, Element | undefined>();
  const restricted = new Map<Element, Element>();
  for (const node of roots.flatMap(redefinitionsIn)) {
    const original = originalOf(node);
    const references = selfReferencesOf(node);
    const fault = faultIn(node, original) ?? faultOf(node, references);
    if (fault) errors.push(invalid(`${tagOf(node)} ${fault}.`, tokensOf(node, "name")[0] ?? ""));
    for (const reference of references) originals.set(reference, original);
    if (references.length === 0 && original) restricted.set(node, original);
  }

  const hidden = new Set(replaced.values());
  const globals = roots.flatMap(globalsIn).filter((node) => !hidden.has(node));
  return { redefinitions: { globals, originals, restricted }, errors };
};
