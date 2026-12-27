import { XSDElement, XSDAttribute } from "@lib/types/xsd.js";
import { IGroupResolver } from "./interfaces.js";

type MaxOccurs = XSDElement["maxOccurs"];

/** Zero wins over unbounded: an element that may not occur cannot be repeated either. */
const multiplyMax = (a: MaxOccurs = 1, b: MaxOccurs = 1): MaxOccurs => {
  if (a === 0 || b === 0) return 0;
  return a === "unbounded" || b === "unbounded" ? "unbounded" : a * b;
};

/** Expands the group references of one element. ElementResolver visits its descendants. */
export class GroupResolver implements IGroupResolver {
  /** One expansion per reference, so that ElementResolver recognises a group that contains itself */
  private expansions = new WeakMap<XSDElement, XSDElement[]>();

  constructor(
    private schema: {
      groups?: Record<string, XSDElement[]>;
      attributeGroups?: Record<string, XSDAttribute[]>;
    },
  ) {}

  resolveGroups(element: XSDElement): XSDElement {
    const resolved: XSDElement = { ...element };

    if (resolved.attributes) {
      resolved.attributes = this.resolveAttributes(resolved.attributes, new Set());
    }
    if (resolved.children) {
      resolved.children = this.expandChildren(resolved.children);
    }
    if (resolved.choices) {
      resolved.choices = resolved.choices.map((choice) => ({
        ...choice,
        elements: this.expandChildren(choice.elements),
      }));
    }
    return resolved;
  }

  private expandChildren(children: XSDElement[]): XSDElement[] {
    return children.flatMap((child) => this.expandGroup(child));
  }

  private expandGroup(child: XSDElement): XSDElement[] {
    const group = child.groupRef && this.schema.groups?.[child.groupRef];
    if (!group) return [child];

    const known = this.expansions.get(child);
    if (known) return known;

    this.rejectCircularGroup(child.groupRef!);
    const expanded = group.map((groupChild) => ({
      ...groupChild,
      minOccurs: (child.minOccurs ?? 1) * (groupChild.minOccurs ?? 1),
      maxOccurs: multiplyMax(child.maxOccurs, groupChild.maxOccurs),
      inAll: child.inAll || groupChild.inAll,
    }));
    this.expansions.set(child, expanded);
    return expanded;
  }

  /** ADR-026: a group that references itself with no element in between rejects the schema. */
  private rejectCircularGroup(name: string): void {
    const seen = new Set<string>();
    const pending = [name];
    for (let current = pending.pop(); current; current = pending.pop()) {
      const refs = (this.schema.groups?.[current] ?? []).flatMap((el) => el.groupRef ?? []);
      if (refs.includes(name)) {
        throw new Error(`Circular group reference: "${name}" contains itself.`);
      }
      pending.push(...refs.filter((ref) => !seen.has(ref)));
      refs.forEach((ref) => seen.add(ref));
    }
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
