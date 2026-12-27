import { XSDFacets } from "@lib/types/xsd.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";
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

export const parseRestrictionFacets = (restriction: Element): XSDFacets => {
  const facets: XSDFacets = {};

  const enumNodes = facetElements(restriction, "enumeration");
  if (enumNodes.length > 0) {
    facets.enumeration = Array.from(enumNodes).map(
      (enumNode) => enumNode.getAttribute("value") || "",
    );
  }

  const patternEls = facetElements(restriction, "pattern");
  if (patternEls.length > 0) {
    // Multiple xs:pattern facets are a union (OR) — join as alternation per XSD 1.0 §4.3.4
    const patterns = Array.from(patternEls)
      .map((el) => el.getAttribute("value"))
      .filter((v): v is string => v !== null && v.length > 0);
    if (patterns.length > 0) {
      facets.pattern =
        patterns.length === 1 ? patterns[0] : patterns.map((p) => `(?:${p})`).join("|");
    }
  }

  const minLenEl = facetElements(restriction, "minLength")[0];
  if (minLenEl) {
    const val = parseInt(minLenEl.getAttribute("value") || "", 10);
    if (!isNaN(val)) facets.minLength = val;
  }

  const maxLenEl = facetElements(restriction, "maxLength")[0];
  if (maxLenEl) {
    const val = parseInt(maxLenEl.getAttribute("value") || "", 10);
    if (!isNaN(val)) facets.maxLength = val;
  }

  const lenEl = facetElements(restriction, "length")[0];
  if (lenEl) {
    const val = parseInt(lenEl.getAttribute("value") || "", 10);
    if (!isNaN(val)) facets.length = val;
  }

  const minInclusiveEl = facetElements(restriction, "minInclusive")[0];
  if (minInclusiveEl) {
    const val = parseNumericValue(minInclusiveEl.getAttribute("value") || "");
    if (!Number.isNaN(val)) facets.minInclusive = val;
  }

  const maxInclusiveEl = facetElements(restriction, "maxInclusive")[0];
  if (maxInclusiveEl) {
    const val = parseNumericValue(maxInclusiveEl.getAttribute("value") || "");
    if (!Number.isNaN(val)) facets.maxInclusive = val;
  }

  const minExclusiveEl = facetElements(restriction, "minExclusive")[0];
  if (minExclusiveEl) {
    const val = parseNumericValue(minExclusiveEl.getAttribute("value") || "");
    if (!Number.isNaN(val)) facets.minExclusive = val;
  }

  const maxExclusiveEl = facetElements(restriction, "maxExclusive")[0];
  if (maxExclusiveEl) {
    const val = parseNumericValue(maxExclusiveEl.getAttribute("value") || "");
    if (!Number.isNaN(val)) facets.maxExclusive = val;
  }

  const totalDigitsEl = facetElements(restriction, "totalDigits")[0];
  if (totalDigitsEl) {
    const val = parseInt(totalDigitsEl.getAttribute("value") || "", 10);
    if (!isNaN(val)) facets.totalDigits = val;
  }

  const fractionDigitsEl = facetElements(restriction, "fractionDigits")[0];
  if (fractionDigitsEl) {
    const val = parseInt(fractionDigitsEl.getAttribute("value") || "", 10);
    if (!isNaN(val)) facets.fractionDigits = val;
  }

  const whiteSpaceEl = facetElements(restriction, "whiteSpace")[0];
  if (whiteSpaceEl) {
    const val = whiteSpaceEl.getAttribute("value");
    if (val === "preserve" || val === "replace" || val === "collapse") {
      facets.whiteSpace = val;
    }
  }

  return facets;
};
