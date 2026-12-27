import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { parseRestrictionFacets } from "./facetParser.js";
import { directXsdChildren, ownSimpleType, ownVariety } from "./ownNodes.js";

type InlineMember = NonNullable<XSDElement["unionInlineMembers"]>[number];

/** A member that is itself a list or union gets no type, so that it accepts every value. */
const parseMember = (simpleType: Element): InlineMember => {
  const restriction = directXsdChildren(simpleType, "restriction")[0];
  if (!restriction) return {};
  const base = restriction.getAttribute("base") ?? undefined;
  return { type: base, ...parseRestrictionFacets(restriction) };
};

export class ParseUnionStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    const simpleType = ownSimpleType(el);
    if (!simpleType) return {};

    const unionEl = ownVariety(simpleType, "union");
    if (!unionEl) return {};

    const result: Partial<XSDElement> = {};

    // Named member types from memberTypes= attribute
    const memberTypesAttr = unionEl.getAttribute("memberTypes");
    if (memberTypesAttr) {
      const types = memberTypesAttr.trim().split(/\s+/).filter(Boolean);
      if (types.length > 0) result.unionMemberTypes = types;
    }

    // Inline xs:simpleType member children
    const inlineSimpleTypes = directXsdChildren(unionEl, "simpleType");

    if (inlineSimpleTypes.length > 0) {
      result.unionInlineMembers = inlineSimpleTypes.map(parseMember);
    }

    return result;
  }
}
