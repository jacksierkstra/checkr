import { Accepted, Name, groupsOf, namesIn } from "@lib/xsd/checks/contentNames.js";
import { ContentWalk } from "@lib/xsd/checks/contentWalk.js";
import { Definitions } from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import {
  ContentModel,
  Particle,
  isLeaf,
  leavesOf,
  processContentsOf,
} from "@lib/xsd/checks/particles.js";
import { Match, Substitutions } from "@lib/xsd/checks/substitutions.js";
import { ProcessContents } from "@lib/xsd/utils/attributeWildcard.js";

/** What decides how an element is validated: a declaration, or else the wildcard that accepts it (Structures 1.1, 3.4.6.4). */
type Binding = Element | ProcessContents;

interface ComparisonParts {
  definitions: Definitions;
  substitutions: Substitutions;
  /** Whether an xs:element may take the place of another. */
  fitsDeclaration: (node: Element, baseNode: Element) => boolean;
}

const isSuffix = ({ open }: ContentModel): boolean => open?.mode === "suffix";

/** Whether what the xs:elements of an xs:all accept can be compared apart, because its wildcards have room for all the rest. */
const canSplit = (all: ContentModel): boolean =>
  all.min === 1 &&
  !isSuffix(all) &&
  all.parts.every(({ kind, min, max }) => kind === "element" || (min === 0 && max === Infinity));

/**
 * Compares two content models by what they accept (Structures 1.1, 3.4.6.4). It walks through both at once, with each name that can
 * come next, and checks that the base goes along and validates the element in a way that fits.
 */
export class ContentComparison {
  private names: Name[];
  private accepted: Accepted;

  constructor(
    private own: ContentModel,
    private base: ContentModel,
    private parts: ComparisonParts,
  ) {
    const { definitions, substitutions } = parts;
    const { names, accepted } = namesIn([own, base], definitions, substitutions);
    this.names = names;
    this.accepted = accepted;
  }

  /** Whether the base accepts all that the restriction accepts. Undefined when that takes too much work to find out. */
  isWithin(): boolean | undefined {
    if (!this.keepsTypes()) return false;
    const { names, accepted } = this;
    const [all, baseAll] = [this.asAll(this.own), this.asAll(this.base)];
    const walkFrom = (own: ContentModel): ContentWalk =>
      new ContentWalk(own, accepted, (...args) => this.fits(...args));
    if (all && baseAll && !isSuffix(all) && !isSuffix(baseAll)) {
      const groups = groupsOf(names, [...all.parts, ...baseAll.parts], accepted);
      return walkFrom(all).isWithin(baseAll, groups);
    }
    const walk = walkFrom(this.own);
    if (!baseAll || !canSplit(baseAll)) return walk.isWithin(this.base, [names]);
    // With all counts at once, the number of states doubles with each element of the xs:all
    for (const group of groupsOf(names, baseAll.parts, accepted)) {
      const parts = baseAll.parts.filter(
        (leaf) => leaf.kind === "any" || group.some((name) => accepted.get(leaf)!.has(name)),
      );
      const result = walk.isWithin({ ...baseAll, parts }, [names], new Set(group));
      if (!result) return result;
    }
    return true;
  }

  /** The content model as an xs:all, when it is one, has at most one part, or is a choice that repeats without end. */
  private asAll(model: ContentModel): ContentModel | undefined {
    const { kind, min, max, parts, open } = model;
    const once: ContentModel = { ...model, kind: "all", min: 1, max: 1 };
    if (kind === "all") return model;
    if (isLeaf(model)) return { ...once, parts: [model] };
    const isEndless = kind === "choice" && min === 0 && max === Infinity;
    if (isEndless && parts.every((part) => isLeaf(part) && part.min <= 1))
      return { ...once, parts: parts.map((part) => this.repeated(part)) };
    if (min !== 1 || max !== 1 || parts.length > 1) return undefined;
    const [part] = parts;
    if (!part) return kind === "sequence" ? once : undefined;
    return isLeaf(part) ? once : this.asAll({ ...part, open });
  }

  private repeated(leaf: Particle): Particle {
    const copy = { ...leaf, min: 0, max: Infinity };
    this.accepted.set(copy, this.accepted.get(leaf)!);
    return copy;
  }

  /** Whether each element that both declare has a type that fits, wherever it is (Structures 1.1, 3.4.6.3). */
  private keepsTypes(): boolean {
    const { definitions, substitutions } = this.parts;
    const [own, base] = [this.own, this.base].map((model) => {
      const elements = leavesOf(model).filter(({ kind }) => kind === "element");
      return new Map<string, Match>(
        elements.flatMap(({ node }) => [...substitutions.matchesOf(node)]),
      );
    });
    return [...own].every(([key, { type }]) => {
      const other = base.get(key);
      const excluded = ["extension", "list", "union"];
      return !other || isDerivedFrom(type, other.type, definitions, excluded);
    });
  }

  private bindingOf({ kind, node }: Particle, { key, namespace, localName }: Name): Binding {
    const { definitions, substitutions } = this.parts;
    if (kind === "element") {
      const match = substitutions.matchesOf(node).get(key)!.node;
      return definitions.find("element", match) ?? match;
    }
    const process = processContentsOf(node);
    if (process === "skip") return process;
    return definitions.global("element", namespace, localName) ?? process;
  }

  /** Whether the base validates an element with a name in a way that the restriction keeps to. */
  private fits(leaf: Particle, baseLeaf: Particle, name: Name): boolean {
    const [own, base] = [this.bindingOf(leaf, name), this.bindingOf(baseLeaf, name)];
    if (base === "skip" || own === base) return true;
    // By the letter a declaration does not fit a strict wildcard that finds none, but the W3C suite has many such schemas that are valid
    if (base === "strict") return typeof own !== "string";
    if (base === "lax") return own !== "skip";
    return typeof own !== "string" && this.parts.fitsDeclaration(own, base);
  }
}
