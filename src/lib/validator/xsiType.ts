import { ValidationError } from "@lib/types/validation.js";
import { Type } from "@lib/xsd/checks/definitions.js";
import { xsiAttribute } from "@lib/validator/assessment.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { ElementDeclaration, Schema } from "@lib/xsd/schema.js";

const nameOf = (type: Type): string =>
  (typeof type === "object" ? type.getAttribute("name") : type) ?? "an anonymous type";

/**
 * The type of an element: that in its xsi:type, or else the declared one. `error` says why the xsi:type is not allowed
 * (Structures 1.0, 3.3.4: Element Locally Valid, 4).
 */
export const actualType = (
  node: Element,
  declaration: ElementDeclaration | undefined,
  schema: Schema,
  located: LocatedNamespaces,
): { type: Type; error?: ValidationError } => {
  const declared = declaration ? declaration.type : "xs:anyType";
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
  const blocked = declaration?.block ?? [];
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
