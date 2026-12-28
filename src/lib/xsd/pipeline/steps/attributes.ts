import { XSDAttribute, XSDElement, XSDVariety } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { namespaceConstraintOf } from "@lib/xsd/utils/attributeWildcard.js";
import { parseRestrictionFacets } from "./facetParser.js";
import { ParseListStep } from "./list.js";
import { directChildElements, directXsdChildren } from "./ownNodes.js";
import { ParseUnionStep } from "./union.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

const listStep = new ParseListStep();
const unionStep = new ParseUnionStep();

/** What the xs:simpleType inside an xs:attribute says; a list or union has no `type`. */
const parseInlineType = (attr: Element): Partial<XSDAttribute> => {
  const simpleType = directXsdChildren(attr, "simpleType")[0];
  if (!simpleType) return {};
  const variety: XSDVariety = { ...listStep.execute(attr), ...unionStep.execute(attr) };
  const restriction = directXsdChildren(simpleType, "restriction")[0];
  const base = restriction?.getAttribute("base");
  return {
    ...(restriction && parseRestrictionFacets(restriction)),
    ...(base && { type: base }),
    ...(Object.keys(variety).length > 0 && { type: undefined, ...variety }),
  };
};

export class ParseAttributesStep implements PipelineStep<Element, Partial<XSDElement>> {
  execute(el: Element): Partial<XSDElement> {
    const { attributes, allowAnyAttribute, anyAttributeProcessContents, anyAttributeNamespace } =
      this.parseAttributeContainer(el);
    const result: Partial<XSDElement> = { attributes };
    if (allowAnyAttribute) {
      result.allowAnyAttribute = true;
      if (anyAttributeProcessContents)
        result.anyAttributeProcessContents = anyAttributeProcessContents;
      if (anyAttributeNamespace !== undefined) result.anyAttributeNamespace = anyAttributeNamespace;
    }
    return result;
  }

  private parseAttributeContainer(container: Element): {
    attributes: XSDAttribute[];
    allowAnyAttribute: boolean;
    anyAttributeProcessContents?: "strict" | "lax" | "skip";
    anyAttributeNamespace?: string;
  } {
    const attributes: XSDAttribute[] = [];
    let allowAnyAttribute = false;
    let anyAttributeProcessContents: "strict" | "lax" | "skip" | undefined;
    let anyAttributeNamespace: string | undefined;

    for (const child of directChildElements(container)) {
      if (!this.isXsdElement(child)) continue;

      switch (child.localName) {
        case "attribute": {
          const parsed = this.parseAttribute(child);
          if (parsed) attributes.push(parsed);
          break;
        }
        case "attributeGroup": {
          const ref = child.getAttribute("ref");
          if (ref) {
            const localName = ref.replace(/^.*:/, "");
            attributes.push({
              name: localName,
              attributeGroupRef: localName,
              use: "optional",
            });
          }
          break;
        }
        case "anyAttribute": {
          allowAnyAttribute = true;
          const pc = child.getAttribute("processContents");
          if (pc === "strict" || pc === "lax" || pc === "skip") {
            anyAttributeProcessContents = pc;
          }
          anyAttributeNamespace = namespaceConstraintOf(child);
          break;
        }
        case "simpleContent":
        case "complexContent": {
          const extension = directChildElements(child).find(
            (n) => this.isXsdElement(n) && n.localName === "extension",
          );
          const restriction = directChildElements(child).find(
            (n) => this.isXsdElement(n) && n.localName === "restriction",
          );
          const content = extension || restriction;
          if (content) {
            const nested = this.parseAttributeContainer(content);
            attributes.push(...nested.attributes);
            if (nested.allowAnyAttribute) {
              allowAnyAttribute = true;
              anyAttributeProcessContents = nested.anyAttributeProcessContents;
              anyAttributeNamespace = nested.anyAttributeNamespace;
            }
          }
          break;
        }
        case "complexType": {
          const nested = this.parseAttributeContainer(child);
          attributes.push(...nested.attributes);
          if (nested.allowAnyAttribute) {
            allowAnyAttribute = true;
            anyAttributeProcessContents = nested.anyAttributeProcessContents;
            anyAttributeNamespace = nested.anyAttributeNamespace;
          }
          break;
        }
        case "extension":
        case "restriction": {
          const nested = this.parseAttributeContainer(child);
          attributes.push(...nested.attributes);
          if (nested.allowAnyAttribute) {
            allowAnyAttribute = true;
            anyAttributeProcessContents = nested.anyAttributeProcessContents;
            anyAttributeNamespace = nested.anyAttributeNamespace;
          }
          break;
        }
      }
    }

    return { attributes, allowAnyAttribute, anyAttributeProcessContents, anyAttributeNamespace };
  }

  parseAttribute(attr: Element): XSDAttribute | null {
    const name = attr.getAttribute("name");
    const ref = attr.getAttribute("ref");

    if (name === null && ref === null) return null;

    if (name === null && ref !== null) {
      const localName = ref.replace(/^.*:/, "");
      const useAttr = attr.getAttribute("use");
      const refAttr: XSDAttribute = { name: localName, ref: localName };
      if (useAttr) refAttr.use = useAttr as "required" | "optional" | "prohibited";
      const fixed = attr.getAttribute("fixed");
      if (fixed !== null) refAttr.fixed = fixed;
      return refAttr;
    }

    const result: XSDAttribute = {
      name: name!,
      type: attr.getAttribute("type") || "xs:string",
      use: (attr.getAttribute("use") as "required" | "optional" | "prohibited") || "optional",
      fixed: attr.getAttribute("fixed") ?? undefined,
      form: this.parseForm(attr),
    };

    return Object.assign(result, parseInlineType(attr));
  }

  private parseForm(attr: Element): "qualified" | "unqualified" | undefined {
    const form = attr.getAttribute("form");
    if (form === "qualified" || form === "unqualified") return form;
    return undefined;
  }

  private isXsdElement(el: Element): boolean {
    return el.namespaceURI === XSD_NAMESPACE;
  }
}
