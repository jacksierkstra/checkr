import { ValidationError, ValidationErrorCode } from "@lib/types/validation.js";
import { Accepts, matchContent } from "@lib/validator/contentMatch.js";
import { localNameOf } from "@lib/xsd/checks/definitions.js";
import { Particle, isLeaf, leavesOf } from "@lib/xsd/checks/particles.js";
import { nameKey } from "@lib/xsd/utils/nodes.js";
import { sum, times } from "@lib/xsd/utils/occurrence.js";

/** How often a part must and can occur in total, given what the element holds. */
interface Demand {
  part: Particle;
  min: number;
  max: number;
}

const labelOf = ({ kind, node }: Particle): string =>
  kind === "element" ? localNameOf(node) : "xs:any";

const occurrences = (count: number): string => (count === Infinity ? "∞" : String(count));

/**
 * Says what is wrong with children that do not fit the content model. It counts: a child is missing or there are too
 * many of it. When every count is right, the order is wrong.
 */
class ContentDiagnosis {
  private demands: Demand[] = [];

  constructor(
    private model: Particle,
    private children: Element[],
    private accepts: Accepts,
    private parent: string,
  ) {}

  errors(): ValidationError[] {
    this.collect(this.model, this.model.min, this.model.max);
    const leaves = this.demands.filter(({ part }) => isLeaf(part));
    const counted = [...this.missing(leaves), ...this.tooMany(leaves)];
    if (counted.length > 0) return counted;
    const choices = this.demands
      .filter(({ part }) => part.kind === "choice")
      .flatMap((demand) => this.choiceErrors(demand, leaves));
    if (choices.length > 0) return choices;
    const names = leavesOf(this.model).map(labelOf).join(", ");
    return [
      this.error(
        "SEQUENCE_VIOLATION",
        `The children of <${this.parent}> appear out of order: they do not fit [${names}].`,
      ),
    ];
  }

  private error(code: ValidationErrorCode, message: string, element = this.parent) {
    return { code, message, element };
  }

  private indexesOf(particle: Particle): number[] {
    const leaves = leavesOf(particle);
    return [...this.children.keys()].filter((i) => leaves.some((leaf) => this.accepts(leaf, i)));
  }

  /** Lists the elements and choices with their totals. `min` and `max` are the rounds of the part itself. */
  private collect(part: Particle, min: number, max: number): void {
    if (isLeaf(part) || part.kind === "choice") {
      this.demands.push({ part, min, max });
      return;
    }
    const rounds = this.roundsOf(part, min, max);
    for (const child of part.parts)
      this.collect(child, times(rounds.min, child.min), times(rounds.max, child.max));
  }

  /** How many rounds of a sequence the children need. Unknown when one of them can also stand elsewhere. */
  private roundsOf(group: Particle, min: number, max: number): { min: number; max: number } {
    const own = new Set(leavesOf(group));
    const others = leavesOf(this.model).filter((leaf) => !own.has(leaf));
    const present = this.indexesOf(group);
    if (present.some((i) => others.some((leaf) => this.accepts(leaf, i)))) return { min, max };
    const needed = group.parts.map((part) => {
      const count = this.indexesOf(part).length;
      // An xs:all has one round at most
      const isCounted = isLeaf(part) && group.kind !== "all";
      return isCounted ? Math.ceil(count / part.max) : Math.min(count, 1);
    });
    const rounds = Math.min(Math.max(min, ...needed), max);
    return { min: rounds, max: rounds };
  }

  /** The leaves that accept the same children as this one. */
  private sameAs(demand: Demand, leaves: Demand[]): Demand[] {
    if (demand.part.kind === "any") return [demand];
    const name = labelOf(demand.part);
    return leaves.filter(({ part }) => part.kind === "element" && labelOf(part) === name);
  }

  private missing(leaves: Demand[]): ValidationError[] {
    const seen = new Set<Particle>();
    return leaves.flatMap((demand) => {
      if (seen.has(demand.part)) return [];
      const same = this.sameAs(demand, leaves);
      same.forEach(({ part }) => seen.add(part));
      const min = sum(same.map((other) => other.min));
      const count = this.indexesOf(demand.part).length;
      if (count >= min) return [];
      const name = labelOf(demand.part);
      const reason = count === 0 ? "is missing" : `occurs ${count} times instead of ${min}`;
      return [
        this.error(
          "MISSING_REQUIRED_ELEMENT",
          demand.part.kind === "any"
            ? `An element that an xs:any accepts is required inside <${this.parent}> but ${reason}.`
            : `Element <${name}> is required inside <${this.parent}> but ${reason}.`,
          name,
        ),
      ];
    });
  }

  /** One error for each name of which there are too many. A name that is only in a choice is up to that choice. */
  private tooMany(leaves: Demand[]): ValidationError[] {
    const parts = leavesOf(this.model);
    const byName = new Map<string, number[]>();
    this.children.forEach((child, i) => {
      const accepting = parts.filter((leaf) => this.accepts(leaf, i));
      const isNamed = accepting.some(({ kind }) => kind === "element");
      // An xs:any accepts any number of names, so what only that accepts counts together: for each xs:any in an xs:all,
      // where no two of them compete
      const wildcard = this.model.kind === "all" ? parts.indexOf(accepting[0]) : "any";
      const key = isNamed ? nameKey(child) : String(wildcard);
      const indexes = byName.get(key);
      if (indexes) indexes.push(i);
      else byName.set(key, [i]);
    });
    return [...byName.values()].flatMap(([first, ...others]) => {
      const name = this.children[first].localName;
      if (!leaves.some(({ part }) => this.accepts(part, first))) return [];
      const count = 1 + others.length;
      const max = sum(
        this.demands.map((demand) => times(demand.max, this.mostIn(demand.part, first))),
      );
      if (count <= max) return [];
      return [
        this.error(
          "OCCURRENCE_VIOLATION",
          `Element <${name}> occurs ${count} times inside <${this.parent}>, but should occur at most ${max} times.`,
          name,
        ),
      ];
    });
  }

  /** How often a part can hold the child in one round. */
  private mostIn(particle: Particle, index: number): number {
    if (isLeaf(particle)) return this.accepts(particle, index) ? 1 : 0;
    const most = particle.parts.map((part) => times(part.max, this.mostIn(part, index)));
    return particle.kind === "choice" ? Math.max(0, ...most) : sum(most);
  }

  private choiceErrors({ part, min, max }: Demand, leaves: Demand[]): ValidationError[] {
    // What can also stand next to the choice goes there first
    const left = new Map(leaves.map((demand) => [demand.part, demand.max]));
    const indexes = this.indexesOf(part).filter((i) => {
      const next = [...left].find(([leaf, room]) => room > 0 && this.accepts(leaf, i));
      if (next) left.set(next[0], next[1] - 1);
      return !next;
    });
    const accepts: Accepts = (leaf, i) => this.accepts(leaf, indexes[i]);
    if (matchContent({ ...part, min, max }, indexes.length, accepts).isValid) return [];
    const names = part.parts.map((option) => leavesOf(option).map(labelOf).join(" "));
    return [
      this.error(
        "CHOICE_VIOLATION",
        `Choice error: Expected ${min}–${occurrences(max)} selections from [${names.join(", ")}], but found ${indexes.length} elements that do not fit.`,
      ),
    ];
  }
}

/** What is wrong with children that `matchContent` rejects, when the model accepts each of them somewhere. */
export const contentErrors = (
  model: Particle,
  children: Element[],
  accepts: Accepts,
  parent: string,
): ValidationError[] => new ContentDiagnosis(model, children, accepts, parent).errors();
