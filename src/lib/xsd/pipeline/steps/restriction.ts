import { XSDElement, XSDRestriction } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { ParseAttributesStep } from "./attributes.js";
import { parseSimpleTypeRestriction } from "./inlineSimpleType.js";
import { ParseNestedElementsStep } from "./nestedElement.js";
import { directXsdChildren, ownSimpleType } from "./ownNodes.js";

export class ParseRestrictionsStep implements PipelineStep<Element, Partial<XSDElement>> {
  private attributeParser = new ParseAttributesStep();

  constructor(private nestedElements: ParseNestedElementsStep) {}

  execute(el: Element): Partial<XSDElement> {
    const simpleType = ownSimpleType(el);
    if (simpleType) return parseSimpleTypeRestriction(simpleType);

    // A named type is the complexType itself; an element holds one as a direct child
    const complexType =
      el.localName === "complexType" ? el : directXsdChildren(el, "complexType")[0];
    if (!complexType) return {};

    const content =
      directXsdChildren(complexType, "complexContent")[0] ??
      directXsdChildren(complexType, "simpleContent")[0];
    const restriction = content && directXsdChildren(content, "restriction")[0];
    if (!restriction) return {};

    const parsed = this.parseComplexTypeRestriction(restriction);
    // xs:complexContent mixed= overrides xs:complexType mixed= per XSD 1.0 §3.8.3
    const mixedAttr = content.getAttribute("mixed") ?? complexType.getAttribute("mixed");
    if (mixedAttr === "true") parsed.mixed = true;
    return parsed;
  }

  private parseComplexTypeRestriction(restriction: Element): Partial<XSDElement> {
    const baseType = restriction.getAttribute("base");
    if (!baseType) return {};

    const restrictionDef: XSDRestriction = { base: baseType };

    const { children, choices } = this.nestedElements.parseContainer(restriction);
    if (children.length > 0) restrictionDef.children = children;
    if (choices.length > 0) restrictionDef.choices = choices;
    const wildcards = this.nestedElements.parseWildcards(restriction);
    if (wildcards.length > 0) restrictionDef.wildcards = wildcards;

    const { attributes } = this.attributeParser.execute(restriction);
    if (attributes?.length) restrictionDef.attributes = attributes;

    return { restriction: restrictionDef };
  }
}
