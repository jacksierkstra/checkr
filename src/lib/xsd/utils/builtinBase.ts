import { XSDSchema } from "@lib/types/xsd.js";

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
