import { XSDDerivation, XSDSchema } from "@lib/types/xsd.js";

/** The built-in types that derive from another one than xs:anySimpleType (Datatypes 1.0, 3). */
const BUILTIN_BASES: Record<string, string> = {
  "xs:anySimpleType": "xs:anyType",
  "xs:normalizedString": "xs:string",
  "xs:token": "xs:normalizedString",
  "xs:language": "xs:token",
  "xs:NMTOKEN": "xs:token",
  "xs:Name": "xs:token",
  "xs:NCName": "xs:Name",
  "xs:ID": "xs:NCName",
  "xs:IDREF": "xs:NCName",
  "xs:ENTITY": "xs:NCName",
  "xs:integer": "xs:decimal",
  "xs:nonPositiveInteger": "xs:integer",
  "xs:negativeInteger": "xs:nonPositiveInteger",
  "xs:long": "xs:integer",
  "xs:int": "xs:long",
  "xs:short": "xs:int",
  "xs:byte": "xs:short",
  "xs:nonNegativeInteger": "xs:integer",
  "xs:positiveInteger": "xs:nonNegativeInteger",
  "xs:unsignedLong": "xs:nonNegativeInteger",
  "xs:unsignedInt": "xs:unsignedLong",
  "xs:unsignedShort": "xs:unsignedInt",
  "xs:unsignedByte": "xs:unsignedShort",
};

type Types = XSDSchema["types"];

/** A type of the schema by its local name, any other type as a built-in one under the xs: prefix. */
const canonicalName = (qname: string, types: Types): string => {
  const localName = qname.replace(/^.*:/, "");
  return qname.startsWith("xs:") || !types[localName] ? `xs:${localName}` : localName;
};

const derivationOf = (name: string, types: Types): XSDDerivation | undefined => {
  if (name === "xs:anyType") return undefined;
  const builtinBase = BUILTIN_BASES[name] ?? "xs:anySimpleType";
  return types[name]?.derivation ?? { base: builtinBase, method: "restriction" };
};

export interface TypeStep {
  name: string;
  derivation?: XSDDerivation;
}

/** The type itself, then every type it derives from, up to xs:anyType. */
export function typeAncestry(typeName: string, types: Types): TypeStep[] {
  const steps = new Map<string, TypeStep>();
  let name: string | undefined = canonicalName(typeName, types);
  while (name && !steps.has(name)) {
    const derivation = derivationOf(name, types);
    steps.set(name, { name, derivation });
    name = derivation && canonicalName(derivation.base, types);
  }
  return [...steps.values()];
}

/** The steps from a type to the one it must derive from: none for the type itself, undefined if it does not. */
export function stepsTo(ancestry: TypeStep[], baseName: string, types: Types) {
  const index = ancestry.findIndex(({ name }) => name === canonicalName(baseName, types));
  return index < 0 ? undefined : ancestry.slice(0, index);
}
