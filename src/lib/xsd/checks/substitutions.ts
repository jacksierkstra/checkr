import { Definitions, Type, localNameOf } from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { Particle } from "@lib/xsd/checks/particles.js";
import { NameTest } from "@lib/xsd/utils/attributeWildcard.js";

/** An element that a declaration in a content model accepts. The type is undefined when it is not loaded. */
export interface Match {
  node: Element;
  namespace: string;
  type: Type;
}

/** Finds the elements that a declaration accepts: its own, and the members of its substitution group. */
export class Substitutions {
  private members = new Map<Element, Element[]>();
  private matches = new Map<Element, Map<string, Match>>();

  constructor(private definitions: Definitions) {
    for (const node of definitions.nodes) {
      for (const head of definitions.headsOf(node))
        this.members.set(head, [...(this.members.get(head) ?? []), node]);
    }
  }

  /** What an xs:element accepts, by namespace and name. */
  matchesOf(element: Element): Map<string, Match> {
    let matches = this.matches.get(element);
    if (!matches) {
      const head = element.hasAttribute("ref")
        ? this.definitions.find("element", element)
        : element;
      matches = new Map(
        [element, ...(head ? this.substitutesOf(head) : [])].map((node) => {
          const namespace = this.definitions.namespaceOf(node);
          const type = this.definitions.typeOf(node);
          return [`${namespace} ${localNameOf(node)}`, { node, namespace, type }];
        }),
      );
      this.matches.set(element, matches);
    }
    return matches;
  }

  /** Whether one of the particles is an xs:element that accepts a name: what `##definedSibling` keeps out. */
  siblingsIn(particles: Particle[]): NameTest {
    return (namespace, localName) =>
      particles.some(
        ({ kind, node }) =>
          kind === "element" && this.matchesOf(node).has(`${namespace} ${localName}`),
      );
  }

  /** The members of its substitution group that `block` leaves out, by namespace and name. */
  blockedOf(element: Element): Set<string> {
    const head = this.definitions.find("element", element);
    const allowed = this.matchesOf(element);
    const names = [...(head ? this.membersOf(head) : [])].map(
      (node) => `${this.definitions.namespaceOf(node)} ${localNameOf(node)}`,
    );
    return new Set(names.filter((name) => !allowed.has(name)));
  }

  /** The members of a group, and those of each member that `isHead` accepts. An element with several heads is there once. */
  private membersOf(
    head: Element,
    isHead: (node: Element) => boolean = () => true,
    seen = new Set<Element>(),
  ): Set<Element> {
    for (const node of this.members.get(head) ?? []) {
      if (seen.has(node)) continue;
      seen.add(node);
      if (isHead(node)) this.membersOf(node, isHead, seen);
    }
    return seen;
  }

  /**
   * The members that `block` leaves (Structures 1.0, 3.3.6: Substitution Group OK). An element that blocks substitution
   * has no members, so it passes none on to the head of its own group.
   */
  private substitutesOf(head: Element): Element[] {
    const members = [
      ...this.membersOf(head, (node) => !this.definitions.blockOf(node).includes("substitution")),
    ];
    if (members.length === 0) return members;
    const type = this.definitions.typeOf(head);
    const blocked = this.definitions.blockedBy(head);
    if (blocked.includes("substitution")) return [];
    return members.filter((node) =>
      isDerivedFrom(this.definitions.typeOf(node), type, this.definitions, blocked),
    );
  }
}
