import { Definitions, Type, localNameOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";

/** An element that a declaration in a content model accepts. The type is undefined when it is not loaded. */
interface Match {
  namespace: string;
  type: Type;
}

/** Finds the elements that a declaration accepts: its own, and the members of its substitution group. */
export class Substitutions {
  private members = new Map<Element, Element[]>();
  private matches = new Map<Element, Map<string, Match>>();

  constructor(private definitions: Definitions) {
    for (const node of definitions.nodes) {
      const head = definitions.find("element", node, "substitutionGroup");
      if (head) this.members.set(head, [...(this.members.get(head) ?? []), node]);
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
          return [`${namespace} ${localNameOf(node)}`, { namespace, type }];
        }),
      );
      this.matches.set(element, matches);
    }
    return matches;
  }

  private membersOf(head: Element): Element[] {
    return (this.members.get(head) ?? []).flatMap((node) => [node, ...this.membersOf(node)]);
  }

  /** The members that `block` leaves (Structures 1.0, 3.3.6: Substitution Group OK). */
  private substitutesOf(head: Element): Element[] {
    const members = this.membersOf(head);
    if (members.length === 0) return members;
    const type = this.definitions.typeOf(head);
    const blocked = [head, ...(typeof type === "object" ? [type] : [])].flatMap((node) =>
      node.hasAttribute("block")
        ? tokensOf(node, "block")
        : tokensOf(this.definitions.root, "blockDefault"),
    );
    if (blocked.includes("#all") || blocked.includes("substitution")) return [];
    return members.filter((node) =>
      isDerivedFrom(this.definitions.typeOf(node), type, this.definitions, blocked),
    );
  }
}
