import { ValidationError } from "@lib/types/validation.js";
import { XSDElement, XSDSchema } from "@lib/types/xsd.js";
import { stepsTo, typeAncestry } from "@lib/validator/utils/typeDerivation.js";

const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

/** Strips the namespace prefix from a QName, returning the local name. */
function stripPrefix(qname: string): string {
  const colon = qname.indexOf(":");
  return colon >= 0 ? qname.slice(colon + 1) : qname;
}

/**
 * Returns the xsi:type attribute value from a node if present, or null.
 * Recognises the attribute by namespace URI so any prefix is supported.
 */
export function getXsiTypeValue(node: Element): string | null {
  return node.getAttributeNS(XSI_NAMESPACE, "type") ?? node.getAttribute("xsi:type");
}

/**
 * The result of resolving an xsi:type attribute:
 * - `{ resolved }` — substitution is valid; use this raw type definition (caller must fully resolve it)
 * - `{ errors }` — xsi:type is invalid; propagate these errors
 * - `null` — no xsi:type attribute is present; proceed with the declared schema unchanged
 */
export type XsiTypeResolution = { resolved: XSDElement } | { errors: ValidationError[] } | null;

/**
 * Resolves and validates the xsi:type attribute on an XML node.
 *
 * Checks performed:
 * - Unresolvable type name → TYPE_MISMATCH
 * - Derivation blocked by declared element's `block` attribute → DERIVATION_BLOCKED
 * - Candidate type does not derive from declared type → TYPE_MISMATCH
 * - Built-in type name (`xs:` or `xsd:`) → ignored; the declared type is validated instead (CK-030)
 */
export function resolveXsiType(
  node: Element,
  declaredSchema: XSDElement,
  schema: XSDSchema,
): XsiTypeResolution {
  const xsiTypeValue = getXsiTypeValue(node);
  if (!xsiTypeValue) return null;

  const prefix = xsiTypeValue.includes(":") ? xsiTypeValue.split(":")[0] : null;
  const localName = stripPrefix(xsiTypeValue);
  const isBuiltIn = prefix === "xs" || prefix === "xsd";

  const schemaTypes = schema.types ?? {};
  const candidateType = schemaTypes[localName];

  if (!candidateType) {
    if (isBuiltIn) {
      // Built-in types (xs:string, xs:integer, …) have no entry in schema.types.
      return null;
    }
    return {
      errors: [
        {
          code: "TYPE_MISMATCH",
          message: `xsi:type value "${xsiTypeValue}" cannot be resolved to a type in the schema.`,
          element: declaredSchema.name,
          expected: "a known type",
          actual: xsiTypeValue,
        },
      ],
    };
  }

  const declaredTypeName = declaredSchema.declaredType ?? declaredSchema.type ?? "xs:anyType";
  const ancestry = typeAncestry(localName, schemaTypes);
  const steps = stepsTo(ancestry, declaredTypeName, schemaTypes);

  // A blocked derivation is reported as such, also when the type does not derive from the declared one
  const blocked = declaredSchema.block?.split(/\s+/) ?? [];
  const blockedMethod = (steps ?? ancestry.slice(0, 1))
    .map(({ derivation }) => derivation?.method)
    .find((method) => method && (blocked.includes(method) || blocked.includes("#all")));
  if (blockedMethod) {
    return {
      errors: [
        {
          code: "DERIVATION_BLOCKED",
          message: `xsi:type "${xsiTypeValue}" uses ${blockedMethod} which is blocked on element <${declaredSchema.name}>.`,
          element: declaredSchema.name,
          expected: `not blocked`,
          actual: blockedMethod,
        },
      ],
    };
  }

  if (!steps) {
    return {
      errors: [
        {
          code: "TYPE_MISMATCH",
          message: `xsi:type "${xsiTypeValue}" is not derived from declared type "${declaredTypeName}" on element <${declaredSchema.name}>.`,
          element: declaredSchema.name,
          expected: declaredTypeName,
          actual: xsiTypeValue,
        },
      ],
    };
  }

  // The definition of a type with xs:simpleContent does not hold the type of its value. That is a
  // simple type, unless xs:simpleContent restricts a mixed complex type.
  const simpleContent = candidateType.derivation?.simpleContent;
  const valueType = ancestry.find(({ derivation }) => !derivation?.simpleContent)?.name ?? "";
  const hasValueType = simpleContent && !schemaTypes[valueType]?.complexContent;

  // Valid substitution — return the raw candidate type with what the declaration says about the
  // element itself: its name, for matching in child validators, its value constraint and nillable.
  return {
    resolved: {
      ...candidateType,
      ...(hasValueType && { type: valueType }),
      name: declaredSchema.name,
      default: declaredSchema.default,
      fixed: declaredSchema.fixed,
      nillable: declaredSchema.nillable,
    },
  };
}
