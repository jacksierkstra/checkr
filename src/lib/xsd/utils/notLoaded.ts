import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { directXsdChildren, targetNamespaceOf } from "@lib/xsd/utils/nodes.js";

/**
 * The namespaces in which a name that this document does not declare may be declared in a schema that is not loaded
 * (ADR-009): those of each xs:import, and the target namespace when there is an xs:include or xs:redefine.
 */
export const unloadedNamespaces = (root: Element): Set<string> => {
  const imports = directXsdChildren(root, "import");
  const unloaded = new Set(imports.map((node) => node.getAttribute("namespace")?.trim() ?? ""));
  if (["include", "redefine"].some((name) => directXsdChildren(root, name).length > 0))
    unloaded.add(targetNamespaceOf(root));
  return unloaded;
};

/**
 * Whether a reference in the schema to a name in the namespace that it does not declare is a mistake. One into a
 * namespace that needs an xs:import is not, even when there is none (ADR-034).
 */
export const mustDeclare = (root: Element, namespace: string): boolean =>
  [targetNamespaceOf(root), "", XSD_NAMESPACE].includes(namespace) &&
  !unloadedNamespaces(root).has(namespace);
