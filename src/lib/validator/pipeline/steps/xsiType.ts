import { ValidationError } from "@lib/types/validation.js";
import { XSDElement, XSDSchema } from "@lib/types/xsd.js";
import { isBuiltinType } from "@lib/validator/builtinTypeCheck.js";
import { TypeStep, stepsTo, typeAncestry } from "@lib/validator/utils/typeDerivation.js";
import { ModularTypeReferenceResolver } from "@lib/xsd/resolvers/ModularTypeReferenceResolver.js";
import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

/** The xsi:type of a node, recognised by namespace URI, so any prefix is supported. */
const xsiTypeOf = (node: Element): string =>
  (node.getAttributeNS(XSI_NAMESPACE, "type") ?? node.getAttribute("xsi:type") ?? "").trim();

/** The name with `xs:` when its prefix stands for the XSD namespace in the document, else its local name. */
const typeName = (qname: string, node: Element): string => {
  const [localName, prefix = ""] = qname.split(":").reverse();
  return node.lookupNamespaceURI(prefix) === XSD_NAMESPACE ? `xs:${localName}` : localName;
};

const findType = (name: string, types: XSDSchema["types"]): XSDElement | undefined => {
  if (!isBuiltinType(name)) return types[name];
  return { name, type: name, ...(name === "xs:anyType" && { complexContent: true, mixed: true }) };
};

const declaredTypeName = ({ hasAnonymousType, declaredType, type }: XSDElement): string =>
  hasAnonymousType ? "an anonymous type" : (declaredType ?? type ?? "xs:anyType");

/** The steps from a type to the declared one, or undefined when it does not derive from it. */
function stepsToDeclared(ancestry: TypeStep[], declared: XSDElement, types: XSDSchema["types"]) {
  const steps = declared.hasAnonymousType
    ? undefined
    : stepsTo(ancestry, declaredTypeName(declared), types);
  // What derives from a member type of a union derives from the union, by restriction. Not when the
  // union has facets: the member type would escape them.
  const hasFacets = declared.enumeration || declared.pattern;
  const isMember =
    !hasFacets && declared.unionMemberTypes?.some((member) => stepsTo(ancestry, member, types));
  return steps ?? (isMember ? ancestry : undefined);
}

/** The error when an element may not have the type in its xsi:type. */
function substitutionErrors(
  xsiType: string,
  ancestry: TypeStep[],
  declared: XSDElement,
  types: XSDSchema["types"],
): ValidationError[] {
  const steps = stepsToDeclared(ancestry, declared, types);

  // A blocked derivation is reported as such, also when the type does not derive from the declared one
  const blocked = declared.block?.split(/\s+/) ?? [];
  const blockedMethod = (steps ?? ancestry.slice(0, 1))
    .map(({ derivation }) => derivation?.method)
    .find((method) => method && (blocked.includes(method) || blocked.includes("#all")));
  if (blockedMethod) {
    return [
      {
        code: "DERIVATION_BLOCKED",
        message: `xsi:type "${xsiType}" uses ${blockedMethod} which is blocked on element <${declared.name}>.`,
        element: declared.name,
        expected: `not blocked`,
        actual: blockedMethod,
      },
    ];
  }
  if (steps) return [];
  const expected = declaredTypeName(declared);
  return [
    {
      code: "TYPE_MISMATCH",
      message: `xsi:type "${xsiType}" is not derived from declared type "${expected}" on element <${declared.name}>.`,
      element: declared.name,
      expected,
      actual: xsiType,
    },
  ];
}

/** The type, fully resolved, with what the declaration says about the element itself. */
function withDeclaration(
  type: XSDElement,
  ancestry: TypeStep[],
  declared: XSDElement,
  schema: XSDSchema,
): XSDElement {
  // The definition of a type with xs:simpleContent does not hold the type of its value. That is a
  // simple type, unless xs:simpleContent restricts a mixed complex type.
  const simpleContent = type.derivation?.simpleContent;
  const valueType = ancestry.find(({ derivation }) => !derivation?.simpleContent)?.name ?? "";
  const hasValueType = simpleContent && !schema.types[valueType]?.complexContent;

  return new ModularTypeReferenceResolver(schema).execute({
    ...type,
    ...(hasValueType && { type: valueType }),
    name: declared.name,
    default: declared.default,
    fixed: declared.fixed,
    nillable: declared.nillable,
    notations: declared.notations,
    identityConstraints: declared.identityConstraints,
  });
}

/**
 * The declaration that applies to a node: with the type in its xsi:type, or as it stands when there is
 * none or when it is not allowed. `errors` says why it is not allowed. The only place that reads xsi:type.
 */
export function resolveXsiType(
  node: Element,
  declared: XSDElement,
  schema: XSDSchema,
): { declaration: XSDElement; errors: ValidationError[] } {
  const xsiType = xsiTypeOf(node);
  if (!xsiType) return { declaration: declared, errors: [] };

  const name = typeName(xsiType, node);
  const type = findType(name, schema.types);
  if (!type) {
    const error: ValidationError = {
      code: "TYPE_MISMATCH",
      message: `xsi:type value "${xsiType}" cannot be resolved to a type in the schema.`,
      element: declared.name,
      expected: "a known type",
      actual: xsiType,
    };
    return { declaration: declared, errors: [error] };
  }

  const ancestry = typeAncestry(name, schema.types);
  const errors = substitutionErrors(xsiType, ancestry, declared, schema.types);
  if (errors.length > 0) return { declaration: declared, errors };
  return { declaration: withDeclaration(type, ancestry, declared, schema), errors: [] };
}
