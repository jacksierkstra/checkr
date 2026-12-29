import { xsiAttribute } from "@lib/validator/assessment.js";
import { Schema } from "@lib/xsd/schema.js";
import { directChildElements } from "@lib/xsd/utils/nodes.js";

/**
 * Knows of which namespaces a declaration can be missing because its schema is not loaded (ADR-009): those of
 * which the schema says so, and those for which the document names another schema.
 */
export class LocatedNamespaces {
  private located = new Set<string>();

  constructor(
    private schema: Schema,
    root: Element,
  ) {
    this.collect(root);
  }

  /** Whether a name in the namespace that the schema does not declare is a mistake. */
  isKnown(namespace: string | null): boolean {
    const uri = namespace ?? "";
    const { targetNamespace, unloaded } = this.schema.definitions;
    if (unloaded.has(uri)) return false;
    return uri === targetNamespace || !this.located.has(uri);
  }

  private collect(node: Element): void {
    const pairs = xsiAttribute(node, "schemaLocation")?.split(/\s+/) ?? [];
    pairs.filter((_, i) => i % 2 === 0).forEach((namespace) => this.located.add(namespace));
    if (xsiAttribute(node, "noNamespaceSchemaLocation") !== undefined) this.located.add("");
    directChildElements(node).forEach((child) => this.collect(child));
  }
}
