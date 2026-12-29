import { XSDSchema } from "@lib/types/xsd.js";

/** The built-in types that derive from another one than xs:anySimpleType (Datatypes 1.0, 3). */
export const BUILTIN_BASES: Record<string, string> = {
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

/** The primitive type that a built-in type derives from. A type that is not known is its own. */
export const primitiveOf = (type: string): string => {
  const base = BUILTIN_BASES[type];
  return base && base !== "xs:anyType" ? primitiveOf(base) : type;
};

/** Stands for every list: a length facet counts the items, whatever their type is. */
export const LIST_TYPE = "xs:NMTOKENS";

/** The built-in type that a simple type is derived from; a type that the schema does not define is its own base. */
export const builtinBase = (type: string, types: XSDSchema["types"]): string => {
  if (type.startsWith("xs:")) return type;
  const localName = type.replace(/^.*:/, "");
  const { [localName]: definition, ...otherTypes } = types;
  if (!definition) return type;
  if (definition.listItemType) return LIST_TYPE;

  const base = definition.restriction?.base ?? definition.type;
  return base ? builtinBase(base, otherTypes) : "xs:string";
};
