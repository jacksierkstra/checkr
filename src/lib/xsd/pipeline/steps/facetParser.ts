import { XSDFacets } from "@lib/types/xsd.js";
import { directXsdChildren } from "./ownNodes.js";

/** Every facet of a simple type. The parser fills them; the resolvers carry them to the elements. */
export const FACET_FIELDS = [
  "enumeration",
  "pattern",
  "minLength",
  "maxLength",
  "length",
  "minInclusive",
  "maxInclusive",
  "minExclusive",
  "maxExclusive",
  "totalDigits",
  "fractionDigits",
  "whiteSpace",
] as const satisfies readonly (keyof XSDFacets)[];

/**
 * The facets of `restriction` itself, or else those of its anonymous base type. Never deeper: an
 * xs:attribute in a simpleContent restriction carries facets of its own.
 */
const facetElements = (restriction: Element, name: string): Element[] => {
  const own = directXsdChildren(restriction, name);
  if (own.length > 0) return own;
  const baseType = directXsdChildren(restriction, "simpleType")[0];
  const baseRestriction = baseType && directXsdChildren(baseType, "restriction")[0];
  return baseRestriction ? facetElements(baseRestriction, name) : [];
};

const COUNTS = ["minLength", "maxLength", "length", "totalDigits", "fractionDigits"] as const;
const LIMITS = ["minInclusive", "maxInclusive", "minExclusive", "maxExclusive"] as const;

export const parseRestrictionFacets = (restriction: Element): XSDFacets => {
  const facets: XSDFacets = {};
  const firstValue = (name: string): string =>
    facetElements(restriction, name)[0]?.getAttribute("value")?.trim() ?? "";

  const enumeration = facetElements(restriction, "enumeration");
  if (enumeration.length > 0) {
    facets.enumeration = enumeration.map((el) => el.getAttribute("value") ?? "");
  }

  const patterns = facetElements(restriction, "pattern")
    .map((el) => el.getAttribute("value") ?? "")
    .filter(Boolean);
  if (patterns.length > 0) {
    // Multiple xs:pattern facets are a union (OR) — join as alternation per XSD 1.0 §4.3.4
    facets.pattern = patterns.length === 1 ? patterns[0] : patterns.map((p) => `(${p})`).join("|");
  }

  for (const name of COUNTS) {
    const count = parseInt(firstValue(name), 10);
    if (!isNaN(count)) facets[name] = count;
  }
  for (const name of LIMITS) {
    const limit = firstValue(name);
    if (limit) facets[name] = limit;
  }

  const whiteSpace = firstValue("whiteSpace");
  if (whiteSpace === "preserve" || whiteSpace === "replace" || whiteSpace === "collapse") {
    facets.whiteSpace = whiteSpace;
  }

  return facets;
};
