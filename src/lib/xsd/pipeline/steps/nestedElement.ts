import { XSDElement, XSDChoice, XSDModelGroup, XSDWildcard } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { namespaceConstraintOf } from "@lib/xsd/utils/attributeWildcard.js";
import { nestIn, toChoices } from "@lib/xsd/utils/modelGroup.js";
import { ParseIdentityConstraintsStep } from "./identityConstraints.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";
const MODEL_GROUPS = ["sequence", "choice", "all"];

interface Content {
  children: XSDElement[];
  choices: XSDChoice[];
}

const parseWildcard = (any: Element): XSDWildcard => {
  const processContents = any.getAttribute("processContents");
  const namespace = namespaceConstraintOf(any);
  return {
    processContents:
      processContents === "lax" || processContents === "skip" ? processContents : "strict",
    ...(namespace === undefined ? {} : { namespace }),
  };
};

export class ParseNestedElementsStep implements PipelineStep<Element, Partial<XSDElement>> {
  private identityConstraints = new ParseIdentityConstraintsStep();

  constructor(private parseInlineType: (element: Element) => Partial<XSDElement>) {}

  execute(el: Element): Partial<XSDElement> {
    if (this.isXsdElement(el, "group") && !el.getAttribute("ref")) {
      const elements: XSDElement[] = [];
      const group = this.parseModelGroup(el, elements);
      return { ...this.parsed(el), content: { ...group, elements } };
    }
    if (this.isXsdElement(el, "complexType")) return this.parsed(el);

    // An element holds at most one complexType
    const complexType = this.xsdChildren(el).find((child) => child.localName === "complexType");
    return complexType ? this.parsed(complexType) : { children: [], choices: [] };
  }

  private parsed(container: Element): Partial<XSDElement> {
    const wildcards = this.parseWildcards(container);
    return { ...this.parseContainer(container), ...(wildcards.length > 0 ? { wildcards } : {}) };
  }

  /** Every xs:any in a complexType, extension, restriction or group, also those in nested model groups. */
  parseWildcards(container: Element): XSDWildcard[] {
    return this.xsdChildren(container).flatMap((child) => {
      if (child.localName === "any") return [parseWildcard(child)];
      return MODEL_GROUPS.includes(child.localName) ? this.parseWildcards(child) : [];
    });
  }

  /** The content model of a complexType, extension, restriction or group; plain sequences are flattened. */
  parseContainer(el: Element, isInAll: boolean = false): Content {
    const content: Content = { children: [], choices: [] };

    for (const child of this.xsdChildren(el)) {
      if (this.isPlain(child)) {
        const nested = this.parseContainer(child, isInAll || child.localName === "all");
        const isOptionalAll = child.localName === "all" && child.getAttribute("minOccurs") === "0";
        content.children.push(
          ...nested.children.map((member) =>
            isOptionalAll ? { ...member, optionalAll: true } : member,
          ),
        );
        content.choices.push(...nested.choices);
      } else if (MODEL_GROUPS.includes(child.localName)) {
        const elements: XSDElement[] = [];
        const group = this.parseModelGroup(child, elements, isInAll);
        content.choices.push(...toChoices(group, elements));
      } else {
        content.children.push(...this.parseMember(child, isInAll));
      }
    }
    return content;
  }

  /** A model group with everything nested in it. Adds each element it holds to `elements`. */
  private parseModelGroup(
    el: Element,
    elements: XSDElement[],
    isInAll: boolean = false,
  ): XSDModelGroup {
    const minOccurs = this.parseOccurrence(el.getAttribute("minOccurs"), 1);
    const maxOccurs = this.parseMaxOccurrence(el.getAttribute("maxOccurs"), 1);
    const group: XSDModelGroup = {
      ...(minOccurs !== 1 ? { minOccurs } : {}),
      ...(maxOccurs !== 1 ? { maxOccurs } : {}),
      ...(el.localName !== "choice" ? { isSequence: true } : {}),
      parts: [],
    };
    for (const child of this.xsdChildren(el)) {
      if (child.localName === "any") {
        group.parts.push("any");
      } else if (MODEL_GROUPS.includes(child.localName)) {
        const inAll = isInAll || child.localName === "all";
        group.parts.push(...nestIn(group, this.parseModelGroup(child, elements, inAll)));
      } else {
        const members = this.parseMember(child, isInAll);
        group.parts.push(...members.map((member) => elements.push(member) - 1));
      }
    }
    return group;
  }

  /** The element that an xs:element or an xs:group reference declares; none for any other node. */
  private parseMember(el: Element, isInAll: boolean): XSDElement[] {
    const isElement = el.localName === "element";
    if (!isElement && el.localName !== "group") return [];
    const member = isElement ? this.parseElement(el, isInAll) : this.parseGroupRef(el, isInAll);
    if (!member) return [];
    return [isInAll ? { ...member, inAll: true } : member];
  }

  private parseGroupRef(el: Element, isInAll: boolean): XSDElement | null {
    const ref = el.getAttribute("ref");
    if (!ref) return null;
    const name = ref.replace(/^.*:/, "");
    const minOccurs = this.parseOccurrence(el.getAttribute("minOccurs"), 1);
    const maxOccurs = this.parseMaxOccurrence(el.getAttribute("maxOccurs"), 1);
    return {
      name,
      groupRef: name,
      minOccurs,
      maxOccurs: isInAll && maxOccurs !== "unbounded" ? Math.min(maxOccurs, 1) : maxOccurs,
    };
  }

  /** Whether the content is flattened into its parent: an xs:all, or an xs:sequence that occurs once. */
  private isPlain(el: Element): boolean {
    if (el.localName !== "sequence") return el.localName === "all";
    return (
      this.parseOccurrence(el.getAttribute("minOccurs"), 1) === 1 &&
      this.parseMaxOccurrence(el.getAttribute("maxOccurs"), 1) === 1
    );
  }

  private xsdChildren(el: Element): Element[] {
    return Array.from(el.childNodes).filter(
      (node): node is Element =>
        node.nodeType === 1 && (node as Element).namespaceURI === XSD_NAMESPACE,
    );
  }

  private parseOccurrence(attr: string | null, defaultVal: number): number {
    if (!attr || attr.trim() === "") return defaultVal;
    const parsed = parseInt(attr, 10);
    return isNaN(parsed) ? defaultVal : parsed;
  }

  private parseMaxOccurrence(
    attr: string | null,
    defaultVal: number | "unbounded",
  ): number | "unbounded" {
    if (!attr || attr.trim() === "") return defaultVal;
    if (attr === "unbounded") return "unbounded";
    const parsed = parseInt(attr, 10);
    return isNaN(parsed) ? defaultVal : parsed;
  }

  private parseElement(el: Element, isInAll: boolean): XSDElement | null {
    const name = el.getAttribute("name");
    const ref = el.getAttribute("ref");

    // Use ref local name as element name when ref is present but name is absent
    const effectiveName = name ?? (ref ? ref.replace(/^.*:/, "") : null);
    if (!effectiveName) return null;

    const minOccursAttr = el.getAttribute("minOccurs");
    const minOccurs = parseInt(
      minOccursAttr && minOccursAttr.trim() !== "" ? minOccursAttr : "1",
      10,
    );

    const maxOccursAttr = el.getAttribute("maxOccurs");
    let maxOccurs: number | "unbounded" =
      maxOccursAttr === "unbounded"
        ? "unbounded"
        : parseInt(maxOccursAttr && maxOccursAttr.trim() !== "" ? maxOccursAttr : "1", 10);
    if (isInAll) {
      maxOccurs = maxOccurs === "unbounded" ? 1 : Math.min(maxOccurs, 1);
    }

    const xsdElement: XSDElement = {
      name: effectiveName,
      minOccurs,
      maxOccurs,
    };

    if (ref && !name) {
      // Mark as a ref placeholder; resolver will replace with global definition
      xsdElement.ref = ref.replace(/^.*:/, "");
      // Kept when the resolver stops at a declaration that contains itself
      xsdElement.form = "qualified";
      return xsdElement;
    }

    const typeAttr = el.getAttribute("type");
    if (typeAttr) {
      xsdElement.type = typeAttr;
    }

    const form = el.getAttribute("form");
    if (form === "qualified" || form === "unqualified") {
      xsdElement.form = form;
    }

    const block = el.getAttribute("block");
    if (block !== null) {
      xsdElement.block = block;
    }

    const final = el.getAttribute("final");
    if (final !== null) {
      xsdElement.final = final;
    }

    const abstract = el.getAttribute("abstract");
    if (abstract === "true") {
      xsdElement.abstract = true;
    }

    const nillable = el.getAttribute("nillable");
    if (nillable === "true") {
      xsdElement.nillable = true;
    }

    const defaultAttr = el.getAttribute("default");
    if (defaultAttr !== null) xsdElement.default = defaultAttr;

    const fixedAttr = el.getAttribute("fixed");
    if (fixedAttr !== null) xsdElement.fixed = fixedAttr;

    return {
      ...xsdElement,
      ...this.identityConstraints.execute(el),
      ...this.parseInlineType(el),
    };
  }

  private isXsdElement(el: Element, name: string): boolean {
    return el.localName === name && el.namespaceURI === XSD_NAMESPACE;
  }
}
