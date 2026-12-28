import { XSDAttribute, XSDElement, XSDExtension } from "@lib/types/xsd.js";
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
    if (!complexType) {
      if (directXsdChildren(el, "simpleType")[0]) return { hasAnonymousType: true };
      return this.hasAnyType(el) ? { complexContent: true, mixed: true } : {};
    }

    const mixed = complexType.getAttribute("mixed");
    const result: Partial<XSDElement> = el === complexType ? {} : { hasAnonymousType: true };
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

    const { children, choices } = this.nestedElements.parseContainer(extension);
    // In a named type a ref is not supported yet: it becomes an element without a name.
    if (children.length > 0) {
      extensionDef.children =
        el === complexType
          ? children.map((child) => (child.ref ? { ...child, name: "", ref: undefined } : child))
          : children;
    }
    if (choices.length > 0) extensionDef.choices = choices;
    const wildcards = this.nestedElements.parseWildcards(extension);
    if (wildcards.length > 0) extensionDef.wildcards = wildcards;

    const attributes = this.parseAttributes(extension);
    if (attributes.length > 0) extensionDef.attributes = attributes;

    return { ...result, extension: extensionDef };
  }

  private parseAttributes(extension: Element): XSDAttribute[] {
    const { attributes = [] } = this.attributeParser.execute(extension);
    return attributes.map((attr) => {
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

  /** Whether an xs:element without an inline type has type xs:anyType, stated or for lack of a type. */
  private hasAnyType(el: Element): boolean {
    if (el.localName !== "element") return false;
    const type = el.getAttribute("type");
    if (type) return type === "xs:anyType";
    // A member of a substitution group without a type has the type of its head
    return !el.getAttribute("substitutionGroup");
  }
}
