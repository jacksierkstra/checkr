import { XSDElement, XSDRestriction } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { parseSimpleTypeRestriction } from "./inlineSimpleType.js";
import { ParseNestedElementsStep } from "./nestedElement.js";
import { directXsdChildren, ownSimpleType } from "./ownNodes.js";

export class ParseRestrictionsStep implements PipelineStep<Element, Partial<XSDElement>> {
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

    const { children, choices, ...wildcard } = this.nestedElements.parseContainer(restriction);
    if (children.length > 0) restrictionDef.children = children;
    if (choices.length > 0) restrictionDef.choices = choices;

    const attributes = this.parseRestrictionAttributes(restriction);
    if (attributes.length > 0) restrictionDef.attributes = attributes;

    return { restriction: restrictionDef, ...(wildcard.allowAnyChild ? wildcard : {}) };
  }

  private parseRestrictionAttributes(restriction: Element): Array<{
    name: string;
    type?: string;
    use?: "required" | "optional" | "prohibited";
    fixed?: string;
    default?: string;
    attributeGroupRef?: string;
  }> {
    const results: Array<{
      name: string;
      type?: string;
      use?: "required" | "optional" | "prohibited";
      fixed?: string;
      default?: string;
      attributeGroupRef?: string;
    }> = [];
    directXsdChildren(restriction, "attribute").forEach((attrEl) => {
      const name = attrEl.getAttribute("name");
      const ref = attrEl.getAttribute("ref");
      if (!name && !ref) return;
      if (!name && ref) {
        const localRef = ref.replace(/^.*:/, "");
        results.push({ name: localRef, attributeGroupRef: localRef, use: "optional" });
        return;
      }
      const attr: {
        name: string;
        type?: string;
        use?: "required" | "optional" | "prohibited";
        fixed?: string;
        default?: string;
      } = { name: name! };
      const type = attrEl.getAttribute("type");
      if (type) attr.type = type;
      const use = attrEl.getAttribute("use");
      if (use === "required" || use === "optional" || use === "prohibited") attr.use = use;
      const fixed = attrEl.getAttribute("fixed");
      if (fixed !== null) attr.fixed = fixed;
      const def = attrEl.getAttribute("default");
      if (def !== null) attr.default = def;
      results.push(attr);
    });
    return results;
  }
}
