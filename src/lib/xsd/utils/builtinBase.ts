import { XSDSchema } from "@lib/types/xsd.js";

/** Stands for every list: a length facet counts the items, whatever their type is. */
const LIST_TYPE = "xs:NMTOKENS";

/** The built-in type that a simple type is derived from, under the xs: prefix. */
export const builtinBase = (type: string, types: XSDSchema["types"]): string => {
  const localName = type.replace(/^.*:/, "");
  const { [localName]: definition, ...otherTypes } = types;
  if (/^xsd?:/.test(type) || !definition) return `xs:${localName}`;
  if (definition.listItemType) return LIST_TYPE;

  const base = definition.restriction?.base ?? definition.type;
  return base ? builtinBase(base, otherTypes) : "xs:string";
};
