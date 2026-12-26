import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { directChildElements, ownSimpleType } from "./ownNodes.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

export class ParseListStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    let simpleType = ownSimpleType(el);
    if (!simpleType) {
      simpleType = directChildElements(el).find((child) => child.nodeName === "xs:simpleType");
    }
    if (!simpleType) return {};

    let listEl = simpleType.getElementsByTagNameNS(XSD_NAMESPACE, "list")[0] as Element;
    if (!listEl) {
      listEl = simpleType.getElementsByTagName("xs:list")[0] as Element;
    }
    if (!listEl) return {};

    const itemType = listEl.getAttribute("itemType");
    if (!itemType) return {};

    return { listItemType: itemType };
  }
}
