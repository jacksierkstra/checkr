import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { ParseAttributesStep } from "./attributes.js";
import { parseRestrictionFacets } from "./facetParser.js";
import { directXsdChildren } from "./ownNodes.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

export class ParseSimpleContentStep implements PipelineStep<Element, Partial<XSDElement>> {
  private attributeParser = new ParseAttributesStep();

  execute(el: Element): Partial<XSDElement> {
    const complexType = directXsdChildren(el, "complexType")[0];
    if (!complexType) return {};

    const simpleContent = directXsdChildren(complexType, "simpleContent")[0];
    if (!simpleContent) return {};

    const extension = directXsdChildren(simpleContent, "extension")[0];
    if (extension) {
      return this.parseExtension(extension);
    }

    const restriction = directXsdChildren(simpleContent, "restriction")[0];
    if (restriction) {
      return this.parseRestriction(restriction);
    }

    return {};
  }

  private parseExtension(extension: Element): Partial<XSDElement> {
    const base = extension.getAttribute("base");
    if (!base) return {};

    const result: Partial<XSDElement> = {};

    // If base is a built-in xs: type, set it as the element type directly
    if (base.startsWith("xs:")) {
      result.type = base;
    }

    // Extract attributes from the extension
    const attrsResult = this.attributeParser.execute(extension);
    if (attrsResult.attributes && attrsResult.attributes.length > 0) {
      result.attributes = attrsResult.attributes.map((attr) => {
        const attrEl = Array.from(
          extension.getElementsByTagNameNS(XSD_NAMESPACE, "attribute"),
        ).find((a) => a.getAttribute("name") === attr.name);
        if (attrEl) {
          const fixed = attrEl.getAttribute("fixed");
          const defaultVal = attrEl.getAttribute("default");
          return {
            ...attr,
            ...(fixed != null ? { fixed } : {}),
            ...(defaultVal != null ? { default: defaultVal } : {}),
          };
        }
        return attr;
      });
    }

    // The base is a named type: TypeExtender adds its attributes
    if (!base.startsWith("xs:")) {
      result.extension = { base, simpleContent: true, attributes: result.attributes };
    }

    return result;
  }

  private parseRestriction(restriction: Element): Partial<XSDElement> {
    const base = restriction.getAttribute("base");
    if (!base) return {};

    const result: Partial<XSDElement> = { ...parseRestrictionFacets(restriction) };

    if (base.startsWith("xs:")) {
      result.type = base;
    } else {
      // Named base type — store as restriction so TypeRestrictor can resolve attributes + facets
      result.restriction = { base, simpleContent: true, ...parseRestrictionFacets(restriction) };
    }

    // Extract attributes defined in the restriction (stored in restriction.attributes for merging)
    const attrsResult = this.attributeParser.execute(restriction);
    if (attrsResult.attributes && attrsResult.attributes.length > 0) {
      if (result.restriction) {
        result.restriction.attributes = attrsResult.attributes;
      } else {
        result.attributes = attrsResult.attributes;
      }
    }

    return result;
  }
}
