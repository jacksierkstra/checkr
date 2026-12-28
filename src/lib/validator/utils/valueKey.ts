import { XSDDerivation, XSDFacets, XSDSchema } from "@lib/types/xsd.js";
import { isValidBuiltinType, normalizeValue } from "@lib/xsd/utils/builtinTypeCheck.js";
import { typeAncestry } from "@lib/validator/utils/typeDerivation.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";

/** As text, because a number would round it. */
function canonicalDecimal(text: string): string {
  const [intPart, fracPart = ""] = text.replace(/^[+-]/, "").split(".");
  const digits = `${intPart.replace(/^0+/, "")}.${fracPart.replace(/0+$/, "")}`;
  return text.startsWith("-") && digits !== "." ? `-${digits}` : digits;
}

const asIs = (text: string): string => text;

/** For each primitive type, one text for all spellings of a value. Dates and times are left as they are. */
const PRIMITIVES = new Map<string, (text: string) => string>([
  ["xs:decimal", canonicalDecimal],
  ["xs:float", (text) => String(Math.fround(Number(parseNumericValue(text))))],
  ["xs:double", (text) => String(Number(parseNumericValue(text)))],
  ["xs:boolean", (text) => String(text === "true" || text === "1")],
  ["xs:hexBinary", (text) => text.toUpperCase()],
  ["xs:base64Binary", (text) => text.replace(/\s/g, "")],
  ["xs:string", asIs],
  ["xs:anyURI", asIs],
  ["xs:QName", asIs],
  ["xs:NOTATION", asIs],
  ["xs:duration", asIs],
  ["xs:dateTime", asIs],
  ["xs:date", asIs],
  ["xs:time", asIs],
  ["xs:gYear", asIs],
  ["xs:gYearMonth", asIs],
  ["xs:gMonth", asIs],
  ["xs:gMonthDay", asIs],
  ["xs:gDay", asIs],
]);

/** The declaration of an element or an attribute. */
interface ValueDeclaration extends XSDFacets {
  type?: string;
  derivation?: XSDDerivation;
}

/**
 * A text that two values share when they are the same value of the same primitive type. A value without
 * a known primitive type, such as a list or a union, counts as a string.
 */
export function valueKey(
  raw: string,
  declaration: ValueDeclaration | undefined,
  types: XSDSchema["types"],
): string {
  const type = declaration?.type ?? declaration?.derivation?.base;
  const ancestry = type ? typeAncestry(type, types).map(({ name }) => name) : [];
  const primitive = ancestry.find((name) => PRIMITIVES.has(name));
  if (!primitive) return `xs:string ${raw.trim()}`;

  const builtin = ancestry.find((name) => name.startsWith("xs:"));
  const text = normalizeValue(raw, { ...declaration, measuredAs: builtin });
  const canonical = isValidBuiltinType(text, primitive) ? PRIMITIVES.get(primitive) : undefined;
  return `${primitive} ${canonical?.(text) ?? text}`;
}
