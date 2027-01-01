import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { directXsdChildren, targetNamespaceOf } from "@lib/xsd/utils/nodes.js";

/** The elements that bring in a schema of the same namespace. */
export const INCLUSIONS = ["include", "redefine", "override"];

/** Which definitions the xs:redefine elements of a schema replace (Structures 1.0, 4.2.2). */
export interface Redefinitions {
  /** All children of each xs:schema and xs:redefine, without the definitions that are replaced. */
  globals: Element[];
  /** What the reference of a redefinition to its own name stands for; undefined when that is not loaded. */
  originals: Map<Element, Element | undefined>;
  /** Each group and attribute group without such a reference, with the one that it replaces and has to restrict. */
  restricted: Map<Element, Element>;
}

/** The documents that form one schema. */
export interface SchemaDocuments {
  /** The xs:schema of each. */
  roots: Element[];
  /** The XSD elements in them, each declaration replaced as an xs:override asks. */
  nodes: Element[];
  /** The xs:schema in which an xs:override puts a node: its defaults apply there (Structures 1.1, 4.2.5). */
  homes: Map<Element, Element>;
  /** The namespaces in which a name that no document declares may be declared in a schema that is not loaded. */
  unloaded: Set<string>;
  redefinitions: Redefinitions;
  /** Whether the caller supplies further documents (ADR-036). If not, those are skipped (ADR-009). */
  isResolved: boolean;
}

const importedNamespaces = (root: Element): string[] =>
  directXsdChildren(root, "import").map((node) => node.getAttribute("namespace")?.trim() ?? "");

/**
 * The namespaces in which a name that this document does not declare may be declared in a schema that is not loaded
 * (ADR-009): those of each xs:import, and the target namespace when there is an xs:include, xs:redefine or xs:override.
 */
export const unloadedNamespaces = (root: Element): Set<string> => {
  const unloaded = new Set(importedNamespaces(root));
  if (INCLUSIONS.some((name) => directXsdChildren(root, name).length > 0))
    unloaded.add(targetNamespaceOf(root));
  return unloaded;
};

/** Whether a document may refer to a namespace: its own or one that it imports (Structures 1.0, 4.2.3). */
const isImported = (root: Element, namespace: string): boolean =>
  [targetNamespaceOf(root), XSD_NAMESPACE, ...importedNamespaces(root)].includes(namespace);

/**
 * Whether a reference on a node to a name in the namespace is a mistake, given whether a document declares the name.
 * Without `resolveSchema` one into a namespace that needs an xs:import is not, even when there is none (ADR-034).
 */
export const isMissing = (
  { unloaded, isResolved }: SchemaDocuments,
  node: Element,
  namespace: string,
  isDeclared: boolean,
): boolean => {
  const root = node.ownerDocument.documentElement;
  if (isResolved && !isImported(root, namespace)) return true;
  if (isDeclared || unloaded.has(namespace)) return false;
  return isResolved || [targetNamespaceOf(root), "", XSD_NAMESPACE].includes(namespace);
};
