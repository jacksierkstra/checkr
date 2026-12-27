import { XSDElement, XSDExtension } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { ParseAttributesStep } from "./attributes.js";
import { ParseNestedElementsStep } from "./nestedElement.js";
import { directXsdChildren } from "./ownNodes.js";

export class ParseExtensionStep implements PipelineStep<Element, Partial<XSDElement>> {
  private attributeParser: ParseAttributesStep;
  private readonly XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

  constructor(private nestedElements: ParseNestedElementsStep) {
    this.attributeParser = new ParseAttributesStep();
  }

  execute(el: Element): Partial<XSDElement> {
    // Support both:
    //   1. xs:element containing an inline xs:complexType
    //   2. xs:complexType as the top-level element (named type)
    const complexType: Element | undefined =
      el.localName === "complexType" && el.namespaceURI === this.XSD_NAMESPACE
        ? el
        : directXsdChildren(el, "complexType")[0];
    if (!complexType) return {};

    const mixed = complexType.getAttribute("mixed");
    const result: Partial<XSDElement> = {};
    if (mixed === "true") {
      result.mixed = true;
    }

    if (!directXsdChildren(complexType, "simpleContent")[0]) result.complexContent = true;

    const abstract = el.getAttribute("abstract");
    if (abstract === "true") {
      result.abstract = true;
    }

    const content = directXsdChildren(complexType, "complexContent")[0];
    if (!content) return result;

    // xs:complexContent mixed= overrides xs:complexType mixed= per XSD 1.0 §3.8.3
    const contentMixed = content.getAttribute("mixed");
    if (contentMixed === "true") {
      result.mixed = true;
    } else if (contentMixed === "false") {
      result.mixed = false;
    }

    const extension = directXsdChildren(content, "extension")[0];
    if (!extension) return result;

    const base = extension.getAttribute("base");
    if (!base) return result;

    const extensionDef: XSDExtension = { base };

    const { children, choices, ...wildcard } = this.nestedElements.parseContainer(extension);
    // In a named type a ref is not supported yet: it becomes an element without a name. Reading it
    // makes the W3C test elemZ015 fail, which needs xs:unique on a nested element.
    if (children.length > 0) {
      extensionDef.children =
        el === complexType
          ? children.map((child) => (child.ref ? { ...child, name: "", ref: undefined } : child))
          : children;
    }
    if (choices.length > 0) extensionDef.choices = choices;
    if (wildcard.allowAnyChild) Object.assign(result, wildcard);

    const attributesResult = this.attributeParser.execute(extension);
    if (attributesResult.attributes && attributesResult.attributes.length > 0) {
      extensionDef.attributes = attributesResult.attributes.map((attr) => {
        const attribute = { ...attr };
        const attrElements = extension.getElementsByTagNameNS(this.XSD_NAMESPACE, "attribute");
        const matchingAttr = Array.from(attrElements).find(
          (el) => el.getAttribute("name") === attr.name,
        );
        if (matchingAttr) {
          const fixed = matchingAttr.getAttribute("fixed");
          const defaultVal = matchingAttr.getAttribute("default");
          if (fixed) attribute.fixed = fixed;
          if (defaultVal) attribute.default = defaultVal;
        }
        return attribute;
      });
    }

    return { ...result, extension: extensionDef };
  }
}
