import { XSDElement, XSDRestriction } from "@lib/types/xsd.js";
import { ParseEnumerationStep } from "./enumeration.js";
import { parseRestrictionFacets } from "./facetParser.js";
import { ParseListStep } from "./list.js";
import { directXsdChildren } from "./ownNodes.js";
import { ParseUnionStep } from "./union.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

const enumerationStep = new ParseEnumerationStep();
const listStep = new ParseListStep();
const unionStep = new ParseUnionStep();

export const parseSimpleTypeRestriction = (simpleType: Element): Partial<XSDElement> => {
  const restriction = simpleType.getElementsByTagNameNS(XSD_NAMESPACE, "restriction")[0];
  if (!restriction) return {};

  const base = restriction.getAttribute("base");
  const facets = parseRestrictionFacets(restriction);
  if (!base) return facets;
  if (base.startsWith("xs:")) return { type: base, ...facets };

  const restrictionDef: XSDRestriction = { base, ...facets };
  return { restriction: restrictionDef };
};

/** A restriction of a built-in type under another prefix than xs:, in the form that xs: gives. */
const withBuiltinBase = (simpleType: Element, parsed: Partial<XSDElement>): Partial<XSDElement> => {
  if (!parsed.restriction) return parsed;
  const { base, ...facets } = parsed.restriction;
  const [localName, prefix = ""] = base.split(":").reverse();
  if (simpleType.lookupNamespaceURI(prefix) !== XSD_NAMESPACE) return parsed;
  return { type: `xs:${localName}`, ...facets };
};

/** The type fields a nested element gets from its own xs:simpleType, as the pipeline gives a global one. */
export const parseInlineSimpleType = (element: Element): Partial<XSDElement> => {
  const simpleType = directXsdChildren(element, "simpleType")[0];
  if (!simpleType) return {};
  // The restriction inside a list or union belongs to its item or member type, not to the element
  if (directXsdChildren(simpleType, "list")[0]) {
    return { hasInlineSimpleType: true, ...listStep.execute(simpleType) };
  }
  if (directXsdChildren(simpleType, "union")[0]) {
    return { hasInlineSimpleType: true, unionMemberTypes: [], ...unionStep.execute(simpleType) };
  }
  return {
    hasInlineSimpleType: true,
    ...enumerationStep.execute(simpleType),
    ...withBuiltinBase(simpleType, parseSimpleTypeRestriction(simpleType)),
    ...listStep.execute(simpleType),
    ...unionStep.execute(simpleType),
  };
};
