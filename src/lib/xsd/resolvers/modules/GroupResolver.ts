import { XSDElement, XSDAttribute, XSDChoice } from "@lib/types/xsd.js";
import { IGroupResolver } from "./interfaces.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;
type MaxOccurs = Occurrence["maxOccurs"];
type Wildcard = Pick<XSDElement, "allowAnyChild" | "anyProcessContents" | "anyNamespace">;
type Content = Wildcard & { children: XSDElement[]; choices: XSDChoice[] };
/**
 * What a sequence group becomes when its reference has an occurrence of its own: a sequence with that
 * occurrence, or loose elements. Loose next to the alternatives of a choice, where a sequence of its own
 * would be required too (CK-029).
 */
type Form = "unit" | "loose";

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
  /** One expansion per form of a reference or choice, so that ElementResolver recognises a group that contains itself */
  private expansions = {
    unit: new WeakMap<XSDElement | XSDChoice, Content>(),
    loose: new WeakMap<XSDElement | XSDChoice, Content>(),
  };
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
    const { children, choices, ...wildcard } = this.expandContent(element, "unit");
    if (resolved.children) resolved.children = children;
    if (resolved.choices || choices.length > 0) resolved.choices = choices;
    return { ...resolved, ...wildcard };
  }

  private expandContent(owner: Partial<XSDElement>, form: Form): Content {
    const parts = [
      ...(owner.children ?? []).map((child) => this.expandChild(child, form)),
      ...(owner.choices ?? []).map((choice) => this.expandChoice(choice, form)),
    ];
    return {
      children: parts.flatMap((part) => part.children),
      choices: parts.flatMap((part) => part.choices),
      ...wildcardOf([owner, ...parts]),
    };
  }

  private expandChild(child: XSDElement, form: Form): Content {
    const name = child.groupRef;
    const group = name && this.schema.groups?.[name];
    if (!group) return { children: [child], choices: [] };

    const known = this.expansions[form].get(child);
    if (known) return known;

    // ADR-026: a group that references itself with no element in between rejects the schema
    if (this.expanding.has(name)) {
      throw new Error(`Circular group reference: "${name}" contains itself.`);
    }
    this.expanding.add(name);
    const content = this.expandContent(group, form);
    this.expanding.delete(name);

    const { children: elements } = content;
    const choices = content.choices.map((choice) => repeat(choice, child));
    const { minOccurs, maxOccurs } = child;
    const expanded: Content =
      form === "unit" && isUnit(child, elements)
        ? {
            ...content,
            children: [],
            choices: [{ elements, minOccurs, maxOccurs, isSequence: true }, ...choices],
          }
        : {
            ...content,
            children: elements.map((groupChild) => ({
              ...repeat(groupChild, child),
              inAll: child.inAll || groupChild.inAll,
            })),
            choices,
          };
    this.expansions[form].set(child, expanded);
    return expanded;
  }

  /**
   * A choice inside this one becomes an entry of its own, which has to be satisfied too. Next to other
   * alternatives that would reject valid documents, so there its elements become alternatives of this one.
   */
  private expandChoice(choice: XSDChoice, outer: Form): Content {
    const known = this.expansions[outer].get(choice);
    if (known) return known;

    const separate = choice.isSequence || choice.elements.length === 1;
    const form = separate ? outer : "loose";
    const content = this.expandContent({ children: choice.elements }, form);
    const nested = content.choices.flatMap((inner) => inner.elements);
    const elements = separate ? content.children : [...content.children, ...nested];
    const sequences = [
      ...(choice.sequences ?? []).map(
        (children) => this.expandContent({ children }, form).children,
      ),
      ...choice.elements
        .filter((el) => el.groupRef)
        .map((el) => this.expandChild(el, form).children),
      ...(separate ? [] : content.choices.flatMap((inner) => inner.sequences ?? [])),
    ];
    const expanded: Content = {
      ...content,
      children: [],
      choices: [
        ...(elements.length > 0
          ? [{ ...choice, elements, ...(sequences.length > 0 ? { sequences } : {}) }]
          : []),
        ...(separate ? content.choices.map((inner) => repeat(inner, choice)) : []),
      ],
    };
    this.expansions[outer].set(choice, expanded);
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
      const expanded = this.resolveAttributes(group, stack).filter(
        (member) => member.use !== "prohibited",
      );
      stack.delete(attr.attributeGroupRef);
      return expanded.length > 0 ? expanded : [attr];
    });
  }
}
