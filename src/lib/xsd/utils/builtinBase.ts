/** The built-in types that derive from another one than xs:anySimpleType (Datatypes 1.0, 3), or than xs:anyAtomicType in XSD 1.1. */
export const BUILTIN_BASES: Record<string, string> = {
  "xs:anySimpleType": "xs:anyType",
  "xs:anyAtomicType": "xs:anySimpleType",
  "xs:NMTOKENS": "xs:anySimpleType",
  "xs:IDREFS": "xs:anySimpleType",
  "xs:ENTITIES": "xs:anySimpleType",
  "xs:error": "xs:anySimpleType",
  "xs:dateTimeStamp": "xs:dateTime",
  "xs:yearMonthDuration": "xs:duration",
  "xs:dayTimeDuration": "xs:duration",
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
