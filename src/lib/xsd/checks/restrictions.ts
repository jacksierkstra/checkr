import { ValidationError } from "@lib/types/validation.js";
import {
  Definitions,
  childrenOf,
  derivationOf,
  isTrue,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { keepsFixedValue } from "@lib/xsd/checks/fixedValues.js";
import { Particle, contentModelOf } from "@lib/xsd/checks/particles.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import {
  PROCESS_STRENGTH,
  isWithin,
  namespaceConstraintOf,
} from "@lib/xsd/utils/attributeWildcard.js";

type Range = Pick<Particle, "min" | "max">;

const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);

/** Without this, 0 times unbounded would not be a number. */
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);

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

/** Compares the content of a restriction with that of its base. */
class Restrictions {
  constructor(
    private definitions: Definitions,
    private simpleTypes: SimpleTypes,
    private substitutions: Substitutions,
  ) {}

  /** Whether a type allows no content that its base does not. What is not loaded counts as fitting. */
  isValid(complexType: Element): boolean {
    const [own, base] = [complexType, this.definitions.baseOf(complexType)].map((type) =>
      contentModelOf(type, this.definitions),
    );
    // An empty restriction is compared with its base by `checkDerivations`
    if (!own || !isLoaded(own) || (base && !isLoaded(base))) return true;
    const [particle] = this.simplify(own);
    const [baseParticle] = base ? this.simplify(base) : [];
    if (!particle) return !baseParticle || isEmptiable(baseParticle);
    return baseParticle !== undefined && this.fits(particle, baseParticle);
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
    if (own.kind === "any") return false;
    if (own.kind === "element") {
      if (base.kind === "element") return this.fitsElement(own, base);
      return this.fitsAsGroup(own, base);
    }
    switch (`${own.kind}:${base.kind}`) {
      case "all:all":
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
    const [[name], [baseName]] = [own, base].map((particle) => [
      ...this.substitutions.matchesOf(particle.node).keys(),
    ]);
    if (name !== baseName || !isInRange(own, base)) return false;
    if (node === baseNode) return true;
    const [block, baseBlock] = [node, baseNode].map((n) => this.definitions.blockOf(n));
    return (
      (isTrue(baseNode, "nillable") || !isTrue(node, "nillable")) &&
      keepsFixedValue(node, baseNode, this.definitions, this.simpleTypes) &&
      // The name of an identity constraint is unique, so another declaration never has those of the base
      !childrenOf(node).some(({ localName }) => /^(unique|key|keyref)$/.test(localName)) &&
      baseBlock.every((method) => block.includes(method)) &&
      isDerivedFrom(
        this.definitions.typeOf(node),
        this.definitions.typeOf(baseNode),
        this.definitions,
        ["extension", "list", "union"],
      )
    );
  }

  /** NSCompat, NSSubset and NSRecurseCheckCardinality. */
  private fitsWildcard(own: Particle, base: Particle): boolean {
    return isInRange(totalRangeOf(own), base) && this.isAllowedBy(own, base.node);
  }

  private isAllowedBy({ kind, node, parts }: Particle, wildcard: Element): boolean {
    if (kind !== "element" && kind !== "any")
      return parts.every((part) => this.isAllowedBy(part, wildcard));
    const allowed = { anyAttributeNamespace: namespaceConstraintOf(wildcard) };
    const { targetNamespace } = this.definitions;
    if (kind === "element") {
      const anyAttributeNamespace = this.definitions.namespaceOf(node) || "##local";
      return isWithin({ anyAttributeNamespace }, allowed, targetNamespace);
    }
    const anyAttributeNamespace = namespaceConstraintOf(node);
    return (
      isWithin({ anyAttributeNamespace }, allowed, targetNamespace) &&
      strengthOf(node) >= strengthOf(wildcard)
    );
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

  /** RecurseLax. */
  private fitsAlternatives(parts: Particle[], baseParts: Particle[]): boolean {
    let next = 0;
    for (const base of baseParts) if (next < parts.length && this.fits(parts[next], base)) next++;
    return next === parts.length;
  }

  /** RecurseUnordered. */
  private fitsUnordered(parts: Particle[], baseParts: Particle[]): boolean {
    const left = new Set(baseParts);
    const fitsOne = (part: Particle): boolean => {
      const base = [...left].find((candidate) => this.fits(part, candidate));
      return base !== undefined && left.delete(base);
    };
    return parts.every(fitsOne) && [...left].every(isEmptiable);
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
const strengthOf = (wildcard: Element): number => {
  if (wildcard.localName !== "any") return PROCESS_STRENGTH.skip;
  const [processContents = "strict"] = tokensOf(wildcard, "processContents");
  return PROCESS_STRENGTH[processContents as keyof typeof PROCESS_STRENGTH];
};

/** Reports each restriction of complex content that allows what its base does not. Needs content that is not ambiguous. */
export const checkRestrictions = (
  definitions: Definitions,
  simpleTypes: SimpleTypes,
  substitutions: Substitutions,
): ValidationError[] => {
  const restrictions = new Restrictions(definitions, simpleTypes, substitutions);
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
