import { XSDElement, XSDAttribute, XSDChoice, XSDModelGroup, XSDPart } from "@lib/types/xsd.js";
import { nestIn, toChoices } from "@lib/xsd/utils/modelGroup.js";
import { intersectWildcards } from "@lib/xsd/utils/attributeWildcard.js";
import { IGroupResolver } from "./interfaces.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;
type MaxOccurs = Occurrence["maxOccurs"];
type Wildcard = Pick<XSDElement, "allowAnyChild" | "anyProcessContents" | "anyNamespace">;
type Content = Wildcard & { children: XSDElement[]; choices: XSDChoice[] };
/** What the expansion of a model group finds in it */
interface Found {
  elements: XSDElement[];
  wildcards: Wildcard[];
}

/** Zero wins over unbounded: an element that may not occur cannot be repeated either. */
const multiplyMax = (a: MaxOccurs = 1, b: MaxOccurs = 1): MaxOccurs => {
  if (a === 0 || b === 0) return 0;
  return a === "unbounded" || b === "unbounded" ? "unbounded" : a * b;
};

const repeat = <T extends Occurrence>(item: T, by: Occurrence): T => ({
  ...item,
  minOccurs: (item.minOccurs ?? 1) * (by.minOccurs ?? 1),
  maxOccurs: multiplyMax(item.maxOccurs, by.maxOccurs),
});

/** An element of the referenced group. An optional xs:all stays a unit: its elements keep their `minOccurs`. */
const repeatMember = (member: XSDElement, reference: XSDElement): XSDElement =>
  reference.minOccurs === 0 && member.inAll && !reference.inAll
    ? { ...repeat(member, { maxOccurs: reference.maxOccurs }), optionalAll: true }
    : { ...repeat(member, reference), inAll: reference.inAll || member.inAll };

const wildcardOf = (parts: Wildcard[]): Wildcard => {
  const part = parts.find(({ allowAnyChild }) => allowAnyChild);
  if (!part) return {};
  const { allowAnyChild, anyProcessContents, anyNamespace } = part;
  return { allowAnyChild, anyProcessContents, anyNamespace };
};

/** An xs:all has no order, and may occur only once: its elements stay separate. */
const isUnit = (reference: XSDElement, elements: XSDElement[]): boolean =>
  ((reference.minOccurs ?? 1) !== 1 || (reference.maxOccurs ?? 1) !== 1) &&
  elements.length > 0 &&
  !reference.inAll &&
  !elements.some((element) => element.inAll);

/** Expands the group references of one element. ElementResolver visits its descendants. */
export class GroupResolver implements IGroupResolver {
  /** One expansion per reference, so that ElementResolver recognises a group that contains itself */
  private expansions = new WeakMap<XSDElement, Content>();
  /** The groups being expanded, each referenced by the one before it */
  private expanding = new Set<string>();

  constructor(
    private schema: {
      groups?: Record<string, XSDElement>;
      attributeGroups?: Record<string, XSDElement>;
    },
  ) {}

  resolveGroups(element: XSDElement): XSDElement {
    const resolved: XSDElement = { ...element };

    if (resolved.attributes) {
      resolved.attributes = this.resolveAttributes(resolved.attributes, new Set());
    }
    const { children, choices, ...wildcard } = this.expandContent(element);
    if (resolved.children) resolved.children = children;
    if (resolved.choices || choices.length > 0) resolved.choices = choices;
    return { ...resolved, ...wildcard };
  }

  resolveAttributeWildcard(element: XSDElement): XSDElement {
    return { ...element, ...intersectWildcards(this.attributeWildcards(element, new Set())) };
  }

  /** The wildcard of the owner itself, then those of its groups in document order. */
  private attributeWildcards(owner: XSDElement, seen: Set<XSDElement>): XSDElement[] {
    if (seen.has(owner)) return [];
    seen.add(owner);
    const groups = (owner.attributes ?? []).flatMap(
      ({ attributeGroupRef = "" }) => this.schema.attributeGroups?.[attributeGroupRef] ?? [],
    );
    return [
      ...(owner.allowAnyAttribute === undefined ? [] : [owner]),
      ...groups.flatMap((group) => this.attributeWildcards(group, seen)),
    ];
  }

  private expandContent(owner: Partial<XSDElement>): Content {
    const parts = [
      ...(owner.children ?? []).map((child) => this.expandChild(child)),
      ...(owner.choices ?? []).map((choice) => this.expandChoice(choice)),
    ];
    return {
      children: parts.flatMap((part) => part.children),
      choices: parts.flatMap((part) => part.choices),
      ...wildcardOf([owner, ...parts]),
    };
  }

  private expandChild(child: XSDElement): Content {
    const group = this.groupOf(child);
    if (!group) return { children: [child], choices: [] };

    const known = this.expansions.get(child);
    if (known) return known;

    const content = this.inside(group, () => this.expandContent(group));
    const found: Found = { elements: [], wildcards: [] };
    const expanded: Content = isUnit(child, content.children)
      ? {
          ...content,
          children: [],
          choices: toChoices(this.expandReference(child, group, found), found.elements),
        }
      : {
          ...content,
          children: content.children.map((member) => repeatMember(member, child)),
          choices: content.choices.map((choice) => repeat(choice, child)),
        };
    this.expansions.set(child, expanded);
    return expanded;
  }

  private expandChoice({ elements, ...choice }: XSDChoice): Content {
    const found: Found = { elements: [], wildcards: [] };
    const parts = choice.parts ?? elements.map((_, index) => index);
    const group = this.expandGroup({ ...choice, parts }, elements, found);
    return {
      children: [],
      choices: toChoices(group, found.elements),
      ...wildcardOf(found.wildcards),
    };
  }

  /** The same group with each reference in it replaced by a nested group. */
  private expandGroup(group: XSDModelGroup, elements: XSDElement[], found: Found): XSDModelGroup {
    const expandPart = (part: XSDPart): XSDPart[] => {
      if (part === "any") return [part];
      if (typeof part === "object") return nestIn(group, this.expandGroup(part, elements, found));
      const element = elements[part];
      const target = this.groupOf(element);
      return target
        ? nestIn(group, this.expandReference(element, target, found))
        : [found.elements.push(element) - 1];
    };
    return { ...group, parts: group.parts.flatMap(expandPart) };
  }

  /** The content of the referenced group as one sequence, with the occurrence of the reference. */
  private expandReference(
    { minOccurs, maxOccurs }: XSDElement,
    target: XSDElement,
    found: Found,
  ): XSDModelGroup {
    found.wildcards.push(target);
    const { elements, parts } = target.content ?? { elements: target.children ?? [] };
    const group: XSDModelGroup = {
      ...{ minOccurs, maxOccurs, isSequence: true },
      parts: parts ?? elements.map((_, index) => index),
    };
    return this.inside(target, () => this.expandGroup(group, elements, found));
  }

  private groupOf({ groupRef }: XSDElement): XSDElement | undefined {
    return groupRef ? this.schema.groups?.[groupRef] : undefined;
  }

  /** ADR-026: a group that references itself with no element in between rejects the schema */
  private inside<T>({ name }: XSDElement, expand: () => T): T {
    if (this.expanding.has(name)) {
      throw new Error(`Circular group reference: "${name}" contains itself.`);
    }
    this.expanding.add(name);
    const expanded = expand();
    this.expanding.delete(name);
    return expanded;
  }

  private resolveAttributes(attributes: XSDAttribute[], stack: Set<string>): XSDAttribute[] {
    return attributes.flatMap((attr) => {
      if (!attr.attributeGroupRef) {
        return [attr];
      }

      const group = this.schema.attributeGroups?.[attr.attributeGroupRef];
      if (!group || stack.has(attr.attributeGroupRef)) {
        return [attr];
      }

      stack.add(attr.attributeGroupRef);
      // A prohibited attribute in a group has no effect: it is not part of the group (Structures 1.0, 3.6.2)
      const expanded = this.resolveAttributes(group.attributes ?? [], stack).filter(
        (member) => member.use !== "prohibited",
      );
      stack.delete(attr.attributeGroupRef);
      return expanded.length > 0 ? expanded : [attr];
    });
  }
}
