/**
 * What the length facets count in a value of the given built-in type: octets for binary types,
 * items for lists, characters for the rest. Undefined when they do not limit the type (Datatypes 1.0, 4.3.1.3).
 */
export const valueLength = (text: string, type?: string): number | undefined => {
  switch (type) {
    case "xs:QName":
    case "xs:NOTATION":
      return undefined;
    case "xs:NMTOKENS":
    case "xs:IDREFS":
    case "xs:ENTITIES":
      return text.split(/\s+/).filter(Boolean).length;
    case "xs:hexBinary":
      return text.length / 2;
    case "xs:base64Binary":
      return Math.floor((text.replace(/[\s=]/g, "").length * 3) / 4);
    default:
      return text.length;
  }
};
