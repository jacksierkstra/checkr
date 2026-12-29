import { ValidationError } from "@lib/types/validation.js";
import { Type } from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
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
  const { definitions } = schema;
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
  const type = definitions.typeNamed(name, node);
  if (type === undefined) {
    const [, prefix = ""] = name.split(":").reverse();
    const namespace = node.lookupNamespaceURI(prefix);
    // The document cannot switch off a declaration by naming another schema
    const isKnown = declaration
      ? !definitions.unloaded.has(namespace ?? "")
      : located.isKnown(namespace);
    const isBound = !prefix || namespace;
    if (isBound && !isKnown) return { type };
    return report(
      "TYPE_MISMATCH",
      `xsi:type "${name}" is not a type of the schema.`,
      "a known type",
    );
  }
  const isComplex = typeof declared === "object" && declared.localName === "complexType";
  const blocked = [
    ...(declaration?.block ?? []),
    ...(isComplex ? definitions.blockOf(declared) : []),
  ];
  const isDerived = isDerivedFrom(type, declared, definitions);
  // A blocked derivation is reported as such, also when the type does not derive from the declared one
  if (!isDerivedFrom(type, isDerived ? declared : "xs:anyType", definitions, blocked))
    return report(
      "DERIVATION_BLOCKED",
      `xsi:type "${name}" uses a derivation that <${node.localName}> or its type blocks.`,
      `not ${blocked.join(" or ")}`,
    );
  if (isDerived) return { type };
  return report(
    "TYPE_MISMATCH",
    `xsi:type "${name}" is not derived from the type "${nameOf(declared)}" of <${node.localName}>.`,
    nameOf(declared),
  );
};
