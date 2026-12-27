import { XSDDerivation, XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { directXsdChildren } from "./ownNodes.js";

/** A list or union derives from xs:anySimpleType; an anonymous base type is looked through. */
const simpleTypeBase = (simpleType: Element): string => {
  const restriction = directXsdChildren(simpleType, "restriction")[0];
  const base = restriction?.getAttribute("base");
  if (base) return base;
  const anonymousBase = restriction && directXsdChildren(restriction, "simpleType")[0];
  return anonymousBase ? simpleTypeBase(anonymousBase) : "xs:anySimpleType";
};

const complexTypeDerivation = (complexType: Element): XSDDerivation => {
  const simpleContent = directXsdChildren(complexType, "simpleContent")[0];
  const content = simpleContent ?? directXsdChildren(complexType, "complexContent")[0];
  const extension = content && directXsdChildren(content, "extension")[0];
  const derived = extension ?? (content && directXsdChildren(content, "restriction")[0]);
  return {
    base: derived?.getAttribute("base") || "xs:anyType",
    method: extension ? "extension" : "restriction",
    ...(simpleContent && { simpleContent: true }),
  };
};

/** Reads which type a named type derives from, and how. */
export class ParseDerivationStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    if (el.localName === "simpleType") {
      return { derivation: { base: simpleTypeBase(el), method: "restriction" } };
    }
    return el.localName === "complexType" ? { derivation: complexTypeDerivation(el) } : {};
  }
}
