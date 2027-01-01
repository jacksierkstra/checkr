import { ValidationError } from "@lib/types/validation.js";
import { testedElement } from "@lib/validator/assertedNodes.js";
import { Value, xsiAttribute } from "@lib/validator/assessment.js";
import { assertionFault } from "@lib/xsd/checks/assertions.js";
import { Type } from "@lib/xsd/checks/definitions.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { ElementDeclaration, Schema } from "@lib/xsd/schema.js";

export const nameOf = (type: Type): string =>
  (typeof type === "object" ? type.getAttribute("name") : type) ?? "an anonymous type";

/** What decides the type of an element, next to its declaration. */
interface Surroundings {
  schema: Schema;
  located: LocatedNamespaces;
  /** The inheritable attributes of its ancestors, by namespace and name. */
  inherited: Map<string, Value>;
  /** The type of an element without a declaration, if the content around it declares one for its name. */
  localType?: Type;
}

/** The type without an xsi:type: that of the first xs:alternative that holds, or else the declared one. */
const declaredType = (
  node: Element,
  declaration: ElementDeclaration,
  inherited: Map<string, Value>,
): Pick<ElementDeclaration, "type" | "block"> => {
  const { alternatives } = declaration;
  if (alternatives.length === 0) return declaration;
  const item = testedElement(node, inherited);
  return alternatives.find(({ test }) => !test || !assertionFault(test, [], item)) ?? declaration;
};

/**
 * The type of an element: that in its xsi:type, or else the one of its declaration. `error` says why the xsi:type is not
 * allowed (Structures 1.0, 3.3.4: Element Locally Valid, 4).
 */
export const actualType = (
  node: Element,
  declaration: ElementDeclaration | undefined,
  { schema, located, inherited, localType }: Surroundings,
): { type: Type; error?: ValidationError } => {
  const { type: declared, block: blocked } = declaration
    ? declaredType(node, declaration, inherited)
    : { type: localType ?? "xs:anyType", block: [] };
  const name = xsiAttribute(node, "type");
  if (name === undefined) return { type: declared };

  const report = (
    code: "TYPE_MISMATCH" | "DERIVATION_BLOCKED",
    message: string,
    expected: string,
  ) => ({
    type: declared,
    error: { code, message, element: node.localName, expected, actual: name },
  });
  const { type, fault } = schema.substituteType(name, node, declared, blocked);
  if (type === undefined) {
    const [, prefix = ""] = name.split(":").reverse();
    const namespace = node.lookupNamespaceURI(prefix);
    // The document cannot switch off a declaration by naming another schema
    const isKnown = declaration
      ? schema.isComplete(namespace ?? "") !== false
      : located.isKnown(namespace);
    const isBound = !prefix || namespace;
    if (isBound && !isKnown) return { type };
    return report(
      "TYPE_MISMATCH",
      `xsi:type "${name}" is not a type of the schema.`,
      "a known type",
    );
  }
  if (fault === "blocked")
    return report(
      "DERIVATION_BLOCKED",
      `xsi:type "${name}" uses a derivation that <${node.localName}> or its type blocks.`,
      `not ${blocked.join(" or ")}`,
    );
  if (!fault) return { type };
  return report(
    "TYPE_MISMATCH",
    `xsi:type "${name}" is not derived from the type "${nameOf(declared)}" of <${node.localName}>.`,
    nameOf(declared),
  );
};
