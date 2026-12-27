import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { directXsdChildren, ownSimpleType } from "./ownNodes.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

export class ParseEnumerationStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    const simpleType = ownSimpleType(el);
    if (!simpleType) return {};

    const restriction = directXsdChildren(simpleType, "restriction")[0];
    if (!restriction) return {};

    const enumNodes = restriction.getElementsByTagNameNS(XSD_NAMESPACE, "enumeration");
    const enumeration = Array.from(enumNodes).map(
      (enumNode) => enumNode.getAttribute("value") || "",
    );
    return enumeration.length > 0 ? { enumeration } : {};
  }
}
