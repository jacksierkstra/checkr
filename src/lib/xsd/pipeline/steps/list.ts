import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { ownSimpleType } from "./ownNodes.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

export class ParseListStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    const simpleType = ownSimpleType(el);
    if (!simpleType) return {};

    const listEl = simpleType.getElementsByTagNameNS(XSD_NAMESPACE, "list")[0];
    if (!listEl) return {};

    const itemType = listEl.getAttribute("itemType");
    if (!itemType) return {};

    return { listItemType: itemType };
  }
}
