import { XSDElement, XSDAttribute, XSDChoice } from "@lib/types/xsd.js";
import { IGroupResolver } from "./interfaces.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;
type MaxOccurs = Occurrence["maxOccurs"];
type Wildcard = Pick<XSDElement, "allowAnyChild" | "anyProcessContents" | "anyNamespace">;
type Content = Wildcard & { children: XSDElement[]; choices: XSDChoice[] };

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

/** The alternatives of a choice are counted together, so only the members of a sequence repeat themselves. */
const repeatChoice = (choice: XSDChoice, by: Occurrence): XSDChoice => ({
  ...repeat(choice, by),
  elements: choice.isSequence
    ? choice.elements.map((element) => repeat(element, by))
    : choice.elements,
});

const wildcardOf = (parts: Wildcard[]): Wildcard => {
  const part = parts.find(({ allowAnyChild }) => allowAnyChild);
  if (!part) return {};
  const { allowAnyChild, anyProcessContents, anyNamespace } = part;
  return { allowAnyChild, anyProcessContents, anyNamespace };
};

/** Expands the group references of one element. ElementResolver visits its descendants. */
export class GroupResolver implements IGroupResolver {
  /** One expansion per reference or choice, so that ElementResolver recognises a group that contains itself */
  private expansions = new WeakMap<XSDElement | XSDChoice, Content>();
  /** The groups being expanded, each referenced by the one before it */
  private expanding = new Set<string>();

  constructor(
    private schema: {
      groups?: Record<string, XSDElement>;
      attributeGroups?: Record<string, XSDAttribute[]>;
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
    const name = child.groupRef;
    const group = name && this.schema.groups?.[name];
    if (!group) return { children: [child], choices: [] };

    const known = this.expansions.get(child);
    if (known) return known;

    // ADR-026: a group that references itself with no element in between rejects the schema
    if (this.expanding.has(name)) {
      throw new Error(`Circular group reference: "${name}" contains itself.`);
    }
    this.expanding.add(name);
    const content = this.expandContent(group);
    this.expanding.delete(name);

    const expanded: Content = {
      ...content,
      children: content.children.map((groupChild) => ({
        ...repeat(groupChild, child),
        inAll: child.inAll || groupChild.inAll,
      })),
      choices: content.choices.map((choice) => repeatChoice(choice, child)),
    };
    this.expansions.set(child, expanded);
    return expanded;
  }

  /**
   * A choice inside this one becomes an entry of its own, which has to be satisfied too. Next to other
   * alternatives that would reject valid documents, so there its elements become alternatives of this one.
   */
  private expandChoice(choice: XSDChoice): Content {
    const known = this.expansions.get(choice);
    if (known) return known;

    const content = this.expandContent({ children: choice.elements });
    const separate = choice.isSequence || choice.elements.length === 1;
    const nested = content.choices.flatMap((inner) => inner.elements);
    const elements = separate ? content.children : [...content.children, ...nested];
    const sequences = [
      ...(choice.sequences ?? []).map((children) => this.expandContent({ children }).children),
      ...choice.elements.filter((el) => el.groupRef).map((el) => this.expandChild(el).children),
      ...(separate ? [] : content.choices.flatMap((inner) => inner.sequences ?? [])),
    ];
    const expanded: Content = {
      ...content,
      children: [],
      choices: [
        ...(elements.length > 0
          ? [{ ...choice, elements, ...(sequences.length > 0 ? { sequences } : {}) }]
          : []),
        ...(separate ? content.choices.map((inner) => repeatChoice(inner, choice)) : []),
      ],
    };
    this.expansions.set(choice, expanded);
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
      const expanded = this.resolveAttributes(group, stack);
      stack.delete(attr.attributeGroupRef);
      return expanded.length > 0 ? expanded : [attr];
    });
  }
}
