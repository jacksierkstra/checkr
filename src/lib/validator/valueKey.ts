import { Value } from "@lib/validator/assessment.js";
import { SimpleType, itemsOf, memberOf, normalizeFor } from "@lib/xsd/checks/simpleType.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";
import { momentOf, parseDuration } from "@lib/xsd/utils/compareValues.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";
import { namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

/** As text, because a number would round it. */
const canonicalDecimal = (text: string): string => {
  const [intPart, fracPart = ""] = text.replace(/^[+-]/, "").split(".");
  const digits = `${intPart.replace(/^0+/, "")}.${fracPart.replace(/0+$/, "")}`;
  return text.startsWith("-") && digits !== "." ? `-${digits}` : digits;
};

/** Without a minus in front of a zero. */
const canonicalNumber = (value: number): string => String(value === 0 ? 0 : value);

const canonicalName = (text: string, node: Element): string => {
  const [localName, prefix = ""] = text.split(":").reverse();
  return `{${namespaceOfPrefix(prefix, node) ?? ""}}${localName}`;
};

/** One text for all spellings of a value of a primitive type; that of the other types is the text itself. */
const canonical = (
  text: string,
  primitive: string,
  { xsdVersion }: SimpleType,
  node: Element,
): string => {
  switch (primitive) {
    case "xs:decimal":
      return canonicalDecimal(text);
    case "xs:float":
      return canonicalNumber(Math.fround(parseNumericValue(text)));
    case "xs:double":
      return canonicalNumber(parseNumericValue(text));
    case "xs:boolean":
      return String(text === "true" || text === "1");
    case "xs:hexBinary":
      return text.toUpperCase();
    case "xs:base64Binary":
      return text.replace(/ /g, "");
    case "xs:QName":
    case "xs:NOTATION":
      return canonicalName(text, node);
    case "xs:duration":
      return JSON.stringify(parseDuration(text));
    default: {
      const moment = momentOf(text, primitive, xsdVersion);
      return moment ? JSON.stringify(moment) : text;
    }
  }
};

const keyFor = (type: SimpleType, raw: string, node: Element): string => {
  if (type.variety === "union") {
    const member = memberOf(type, raw);
    return member ? keyFor(member, raw, node) : `xs:string ${raw}`;
  }
  const text = normalizeFor(raw, type);
  const [item] = type.parts;
  if (type.variety === "list") {
    const keys = itemsOf(text).map((one) => (item ? keyFor(item, one, node) : one));
    // In 1.1 a list of one item is the same value as that item (Datatypes 1.1, 2.2.2)
    const isItem = type.xsdVersion === "1.1" && item && keys.length === 1;
    return isItem ? keys[0] : `list ${JSON.stringify(keys)}`;
  }
  const isValid = isValidBuiltinType(text, type.builtin, type.xsdVersion);
  // A value of xs:anySimpleType has no type of its own, so it is compared as text
  const primitive = type.primitive === "xs:anySimpleType" ? "xs:string" : type.primitive;
  return `${primitive} ${isValid ? canonical(text, primitive, type, node) : text}`;
};

/**
 * A text that two values share when they are the same value of the same primitive type. `node` is where the value
 * stands: it knows the prefixes. A value without a known type counts as a string.
 */
export const valueKey = ({ raw, type }: Value, node: Element): string =>
  type ? keyFor(type, raw, node) : `xs:string ${raw}`;
