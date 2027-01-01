import { ValidationError } from "@lib/types/validation.js";
import { Alternatives } from "@lib/xsd/checks/alternatives.js";
import { contentOf } from "@lib/xsd/checks/content.js";
import {
  Definitions,
  childrenOf,
  derivationOf,
  isTrue,
  localNameOf,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { comparedPart, constraintOf } from "@lib/xsd/checks/exclusions.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { keepsFixedValue } from "@lib/xsd/checks/fixedValues.js";
import {
  ContentModel,
  OpenContent,
  Particle,
  contentModelOf,
  processContentsOf,
  wildcardConstraintOf,
} from "@lib/xsd/checks/particles.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import { PROCESS_STRENGTH, allowsName, isWithin } from "@lib/xsd/utils/attributeWildcard.js";
import { sum, times } from "@lib/xsd/utils/occurrence.js";

type Range = Pick<Particle, "min" | "max">;

/** How many elements a particle can match (Structures 1.0, 3.8.6: Effective Total Range). */
const totalRangeOf = ({ kind, min, max, parts }: Particle): Range => {
  if (kind === "element" || kind === "any") return { min, max };
  const ranges = parts.map(totalRangeOf);
  const [mins, maxs] = [ranges.map((range) => range.min), ranges.map((range) => range.max)];
  if (kind !== "choice") return { min: times(min, sum(mins)), max: times(max, sum(maxs)) };
  const least = parts.length > 0 ? Math.min(...mins) : 0;
  return { min: times(min, least), max: times(max, Math.max(0, ...maxs)) };
};

const isEmptiable = (particle: Particle): boolean => totalRangeOf(particle).min === 0;

const isInRange = (own: Range, base: Range): boolean => own.min >= base.min && own.max <= base.max;

const occursOnce = ({ min, max }: Particle): boolean => min === 1 && max === 1;

const isLoaded = ({ kind, parts }: Particle): boolean =>
  kind !== "unknown" && parts.every(isLoaded);

/** Whether the base only has at the end what the restriction accepts anywhere. */
const endsOpen = (own: ContentModel, base: ContentModel): boolean =>
  own.open?.mode === "interleave" && base.open?.mode === "suffix";

/** Compares the content of a restriction with that of its base. */
class Restrictions {
  constructor(
    private definitions: Definitions,
    private simpleTypes: SimpleTypes,
    private substitutions: Substitutions,
    private alternatives: Alternatives,
  ) {}

  /** Whether a type allows no content that its base does not. What is not loaded counts as fitting. */
  isValid(complexType: Element): boolean {
    const baseType = this.definitions.baseOf(complexType);
    const [own, base] = [complexType, baseType].map((type) =>
      contentModelOf(type, this.definitions),
    );
    // An empty restriction is compared with its base by `checkDerivations`
    if (!own || !isLoaded(own) || (base && !isLoaded(base))) return true;
    const [particle] = this.simplify(own);
    const [baseParticle] = base ? this.simplify(base) : [];
    const fits = particle
      ? baseParticle !== undefined && this.fits(particle, baseParticle)
      : !baseParticle || isEmptiable(baseParticle);
    if (!fits || !own.open || !contentOf(baseType, this.definitions)) return fits;
    if (base?.open)
      return (!particle || !endsOpen(own, base)) && this.fitsOpen(own.open, base, base.open);
    // Without particles the open content is all that there is, so an xs:any in the base can allow it
    return !particle && baseParticle !== undefined && this.fits(own.open.wildcard, baseParticle);
  }

  /** Whether open content accepts nothing that the open content of the base does not. Its own xs:any extends no other. */
  private fitsOpen({ wildcard }: OpenContent, base: ContentModel, baseOpen: OpenContent): boolean {
    const { node } = baseOpen.wildcard;
    return (
      isWithin(
        constraintOf(wildcard.node, this.definitions),
        wildcardConstraintOf(node, base, this.definitions),
      ) && strengthOf(wildcard.node) >= strengthOf(node)
    );
  }

  /**
   * What a particle adds to a group of the kind `outer`: nothing when it is empty, and its parts when the group around
   * them is pointless (Structures 1.0, 3.9.6). The head of a substitution group becomes a choice of its members.
   */
  private simplify(particle: Particle, outer?: Particle["kind"]): Particle[] {
    if (particle.kind === "any") return [particle];
    if (particle.kind === "element") {
      const matches = [...this.substitutions.matchesOf(particle.node).values()];
      if (matches.length === 1) return [particle];
      const members = matches.map(({ node }) => ({ ...particle, node, min: 1, max: 1 }));
      return [{ ...particle, kind: "choice", parts: members }];
    }
    const { kind, min } = particle;
    const parts = particle.parts.flatMap((part) => this.simplify(part, kind));
    if (parts.length === 0) return kind === "choice" && min > 0 ? [{ ...particle, parts }] : [];
    const isPointless = parts.length === 1 || (kind === outer && kind !== "all");
    return isPointless && occursOnce(particle) ? parts : [{ ...particle, parts }];
  }

  /** The table of Structures 1.0, 3.9.6: Particle Valid (Restriction). */
  private fits(own: Particle, base: Particle): boolean {
    if (base.kind === "any") return this.fitsWildcard(own, base);
    if (own.kind === "any") return base.kind === "all" && this.fitsAsGroup(own, base);
    if (own.kind === "element") {
      if (base.kind === "element") return this.fitsElement(own, base);
      return this.fitsAsGroup(own, base);
    }
    switch (`${own.kind}:${base.kind}`) {
      case "all:all":
        return isInRange(own, base) && this.fitsAll(own.parts, base.parts);
      case "sequence:sequence":
        return isInRange(own, base) && this.fitsInOrder(own.parts, base.parts);
      case "choice:choice":
        return isInRange(own, base) && this.fitsAlternatives(own.parts, base.parts);
      case "sequence:all":
        return isInRange(own, base) && this.fitsUnordered(own.parts, base.parts);
      case "sequence:choice":
        return this.fitsRounds(own, base);
      default:
        return false;
    }
  }

  /** RecurseAsIfGroup. What repeats can be the element or the group around it: that is the same content. */
  private fitsAsGroup(own: Particle, base: Particle): boolean {
    const once = { min: 1, max: 1 };
    return (
      this.fits({ ...own, ...once, kind: base.kind, parts: [own] }, base) ||
      this.fits({ ...own, kind: base.kind, parts: [{ ...own, ...once }] }, base)
    );
  }

  /** NameAndTypeOK. */
  private fitsElement(own: Particle, base: Particle): boolean {
    const [node, baseNode] = [own, base].map(
      (particle) => this.definitions.find("element", particle.node) ?? particle.node,
    );
    if (this.keyOf(own) !== this.keyOf(base) || !isInRange(own, base)) return false;
    if (node === baseNode) return true;
    const [block, baseBlock] = [node, baseNode].map((n) => this.definitions.blockOf(n));
    return (
      (isTrue(baseNode, "nillable") || !isTrue(node, "nillable")) &&
      keepsFixedValue(node, baseNode, this.definitions, this.simpleTypes) &&
      this.keepsConstraints(node, baseNode) &&
      baseBlock.every((method) => block.includes(method)) &&
      this.alternatives.areSame(node, baseNode) &&
      isDerivedFrom(
        this.definitions.typeOf(node),
        this.definitions.typeOf(baseNode),
        this.definitions,
        ["extension", "list", "union"],
      )
    );
  }

  /**
   * In 1.0 a restriction has no other identity constraints than its base. Their names are unique, so another declaration can
   * have none. In 1.1 it has at least those of its base, by `ref` (Structures 1.1, 3.4.6.4).
   */
  private keepsConstraints(node: Element, baseNode: Element): boolean {
    const own = this.definitions.constraintsOf(node);
    if (this.definitions.xsdVersion === "1.0") return own.length === 0;
    return this.definitions.constraintsOf(baseNode).every((base) => own.includes(base));
  }

  /** NSCompat, NSSubset and NSRecurseCheckCardinality. */
  private fitsWildcard(own: Particle, base: Particle): boolean {
    return isInRange(totalRangeOf(own), base) && this.isAllowedBy(own, base.node);
  }

  private isAllowedBy({ kind, node, parts }: Particle, wildcard: Element): boolean {
    if (kind !== "element" && kind !== "any")
      return parts.every((part) => this.isAllowedBy(part, wildcard));
    const constraint = (any: Element) =>
      comparedPart(constraintOf(any, this.definitions), this.definitions);
    const allowed = constraint(wildcard);
    if (kind === "element")
      return allowsName(allowed, this.definitions.namespaceOf(node), localNameOf(node));
    return isWithin(constraint(node), allowed) && strengthOf(node) >= strengthOf(wildcard);
  }

  /**
   * Recurse. The first part of the base that fits is the right one: if a later one could fit as well, the content of
   * the base would be ambiguous.
   */
  private fitsInOrder(parts: Particle[], baseParts: Particle[]): boolean {
    let next = 0;
    for (const base of baseParts) {
      if (next < parts.length && this.fits(parts[next], base)) next++;
      else if (!isEmptiable(base)) return false;
    }
    return next === parts.length;
  }

  /** The order in an xs:all only matters in 1.0. */
  private fitsAll(parts: Particle[], baseParts: Particle[]): boolean {
    return this.definitions.xsdVersion === "1.1"
      ? this.fitsUnordered(parts, baseParts)
      : this.fitsInOrder(parts, baseParts);
  }

  /** RecurseLax. */
  private fitsAlternatives(parts: Particle[], baseParts: Particle[]): boolean {
    let next = 0;
    for (const base of baseParts) if (next < parts.length && this.fits(parts[next], base)) next++;
    return next === parts.length;
  }

  /** RecurseUnordered. An xs:any is only in an xs:all in 1.1, and what else the base has goes before it. */
  private fitsUnordered(parts: Particle[], baseParts: Particle[]): boolean {
    const isAny = ({ kind }: Particle): boolean => kind === "any";
    const left = new Set([...baseParts.filter((p) => !isAny(p)), ...baseParts.filter(isAny)]);
    const fitsOne = (part: Particle): boolean => {
      const base = [...left].find((candidate) => this.fits(part, candidate));
      return base !== undefined && left.delete(base);
    };
    return (
      parts.every(fitsOne) &&
      [...left].every((base) => isEmptiable(base) && !parts.some((part) => this.takes(part, base)))
    );
  }

  /**
   * Whether a part of a restriction accepts an element that the base validates with a declaration which that part does not
   * keep to (Structures 1.1, 3.4.6.4). An xs:any keeps to it when the global declaration does.
   */
  private takes(part: Particle, left: Particle): boolean {
    return [left, ...left.parts].some((base) => {
      if (base.kind !== "element") return false;
      if (part.kind !== "any")
        return part.kind === "element" && this.keyOf(part) === this.keyOf(base);
      if (!this.isAllowedBy(base, part.node)) return false;
      if (processContentsOf(part.node) === "skip") return true;
      const { node } = base;
      if (node.hasAttribute("ref")) return false;
      const { definitions } = this;
      const global = definitions.global(
        "element",
        definitions.namespaceOf(node),
        localNameOf(node),
      );
      return !global || !this.fitsElement({ ...base, node: global }, base);
    });
  }

  /** The namespace and name of an xs:element. */
  private keyOf({ node }: Particle): string {
    const [name] = this.substitutions.matchesOf(node).keys();
    return name;
  }

  /** MapAndSum: each part of the sequence is a round of the choice. */
  private fitsRounds({ min, max, parts }: Particle, base: Particle): boolean {
    const rounds = { min: times(min, parts.length), max: times(max, parts.length) };
    return (
      isInRange(rounds, base) &&
      parts.every((part) => base.parts.some((candidate) => this.fits(part, candidate)))
    );
  }
}

/** How strictly a wildcard checks. What an extension of xs:anyType inherits is no xs:any, and allows all. */
const strengthOf = (wildcard: Element): number =>
  wildcard.localName === "any" ? PROCESS_STRENGTH[processContentsOf(wildcard)] : 0;

/** Reports each restriction of complex content that allows what its base does not. Needs content that is not ambiguous. */
export const checkRestrictions = (
  definitions: Definitions,
  simpleTypes: SimpleTypes,
  substitutions: Substitutions,
  alternatives: Alternatives,
): ValidationError[] => {
  const restrictions = new Restrictions(definitions, simpleTypes, substitutions, alternatives);
  return definitions.nodes.flatMap((node) => {
    if (node.localName !== "complexType" || childrenOf(node)[0]?.localName !== "complexContent")
      return [];
    const derivation = derivationOf(node)!;
    const isChecked =
      derivation.localName === "restriction" && definitions.baseOf(node) !== undefined;
    if (!isChecked || definitions.baseOf(node) === "xs:anyType" || restrictions.isValid(node))
      return [];
    const name = tokensOf(derivation, "base")[0];
    return [
      invalid(`The content of ${tagOf(derivation)} allows what its base "${name}" does not.`, name),
    ];
  });
};
