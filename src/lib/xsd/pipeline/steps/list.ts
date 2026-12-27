import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { parseRestrictionFacets } from "./facetParser.js";
import { directXsdChildren, ownSimpleType, ownVariety } from "./ownNodes.js";

export class ParseListStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    const simpleType = ownSimpleType(el);
    if (!simpleType) return {};

    const listEl = ownVariety(simpleType, "list");
    if (!listEl) return {};

    const inlineType = directXsdChildren(listEl, "simpleType")[0];
    const restriction = inlineType && directXsdChildren(inlineType, "restriction")[0];
    const itemType = listEl.getAttribute("itemType") || restriction?.getAttribute("base");
    if (!itemType && !inlineType) return {};

    return {
      listItemType: itemType || "xs:anySimpleType",
      ...(restriction && { listItemFacets: parseRestrictionFacets(restriction) }),
    };
  }
}
