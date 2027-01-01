import {
  ContentModel,
  OpenContent,
  Particle,
  elementsFirst,
  isLeaf,
} from "@lib/xsd/checks/particles.js";

type Accepts = (leaf: Particle) => boolean;

/** What takes a child, and where the content model is then. */
interface Taken {
  leaf: Particle;
  state: ContentState;
  /** How many children like this one it can take, one after the other, before it matters how many came. At least one. */
  reach: number;
}

/** Where a walk through the children of an element is in their content model. It does not change. */
export interface ContentState {
  /** Whether the content can end here. */
  isEnd: boolean;
  /** Whether the content can end here, or after more children. */
  canEnd: boolean;
  /** The same for states from which the same children fit. */
  key: string;
  /** Takes the next child, or as many like it as `times`. Undefined when nothing that can come here accepts it. */
  take(accepts: Accepts, times?: number): Taken | undefined;
  /** The state without the counts of these xs:elements of an xs:all, which no child after this one matches. */
  forget(leaves: Set<Particle>): ContentState;
}

/** A number of rounds or children, in which those that make no difference for the rest are the same. */
const cappedCount = (count: number, { min, max }: Particle): number =>
  max === Infinity ? Math.min(count, Math.max(min, 1)) : count;

/** Where a child stands in a particle, and that particle in the one around it. */
interface Place {
  particle: Particle;
  /** How many rounds began, this one included. */
  round: number;
  /** The index of the part that the child is in. */
  part: number;
  outer?: Place;
}

const isRoundEmptiable = ({ kind, parts }: Particle): boolean => {
  if (kind === "element" || kind === "any") return false;
  return kind === "choice" ? parts.some(isEmptiable) : parts.every(isEmptiable);
};

const isEmptiable = (particle: Particle): boolean =>
  particle.min === 0 || isRoundEmptiable(particle);

/** The places that a child can take in one more round of a particle. */
const entriesOf = (particle: Particle, rounds: number, outer?: Place): Place[] => {
  const { kind, max, parts } = particle;
  if (rounds >= max) return [];
  const place = { particle, round: rounds + 1, part: 0, outer };
  if (isLeaf(particle)) return [place];
  if (kind === "choice")
    return parts.flatMap((option, part) => entriesOf(option, 0, { ...place, part }));
  return entriesFrom(place);
};

/** The places in a sequence from a part on, up to the first part that cannot be left out. */
const entriesFrom = (place: Place): Place[] => {
  const option = place.particle.parts[place.part];
  if (!option) return [];
  const entries = entriesOf(option, 0, place);
  return isEmptiable(option)
    ? [...entries, ...entriesFrom({ ...place, part: place.part + 1 })]
    : entries;
};

/** Whether the round of a place can end here. */
const endsRound = ({ particle: { kind, parts }, part }: Place): boolean =>
  kind !== "sequence" || parts.slice(part + 1).every(isEmptiable);

/** Whether the particle of a place can end here. */
const endsParticle = (place: Place): boolean =>
  endsRound(place) && (place.round >= place.particle.min || isRoundEmptiable(place.particle));

const endsAll = (place: Place): boolean =>
  endsParticle(place) && (!place.outer || endsAll(place.outer));

/** The places that the next child can take. */
const placesAfter = (place: Place): Place[] => {
  const { particle, round, part, outer } = place;
  return [
    ...(particle.kind === "sequence" ? entriesFrom({ ...place, part: part + 1 }) : []),
    ...(endsRound(place) ? entriesOf(particle, round, outer) : []),
    ...(outer && endsParticle(place) ? placesAfter(outer) : []),
  ];
};

/** The same for places that only differ in rounds above a minimum. */
const keyOf = ({ particle, round, part, outer }: Place): string =>
  `${Math.min(round, particle.min)}.${part}${outer ? ` ${keyOf(outer)}` : ""}`;

/** Whether a place has as many rounds left as another one with its key, at each level. */
const isAsFree = (place: Place, other: Place): boolean =>
  place.round <= other.round &&
  (!place.outer || !other.outer || isAsFree(place.outer, other.outer));

/**
 * Leaves out each place that allows nothing more than another one. Without this, their number grows with the square of
 * the number of children for a repeated group of a repeated element, such as (a{1,99}){1,99}.
 */
const withoutWorse = (places: Place[]): Place[] => {
  if (places.length === 1) return places;
  const best = new Map<string, Place[]>();
  for (const place of places) {
    const key = keyOf(place);
    const others = best.get(key) ?? [];
    if (others.some((other) => isAsFree(other, place))) continue;
    best.set(key, [...others.filter((other) => !isAsFree(place, other)), place]);
  }
  return [...best.values()].flat();
};

/** How far a count can grow before it matters: to the last child below the minimum, or below the maximum. */
const reachOf = (count: number, { min, max }: Particle): number => {
  if (max === Infinity && count >= min) return Infinity;
  const last = count < min ? min - 1 : max - 1;
  return count === 0 ? 1 : Math.max(last - count, 1);
};

const pathOf = ({ particle, round, part, outer }: Place): string =>
  `${cappedCount(round, particle)}.${part}${outer ? ` ${pathOf(outer)}` : ""}`;

/** In a model that is no xs:all: the places that the next child can take. */
class PathState implements ContentState {
  constructor(
    private options: Place[],
    readonly isEnd: boolean,
    private open?: OpenContent,
  ) {}

  get canEnd(): boolean {
    return this.isEnd || this.options.length > 0;
  }

  get key(): string {
    return [this.isEnd, ...new Set(this.options.map(pathOf))].join();
  }

  take(accepts: Accepts, times = 1): Taken | undefined {
    const { open } = this;
    const fitting = this.options.filter(({ particle }) => accepts(particle));
    const elements = fitting.filter(({ particle }) => particle.kind === "element");
    const places = withoutWorse(elements.length > 0 ? elements : fitting);
    const [{ particle: leaf, round } = { particle: undefined, round: 0 }] = places;
    if (leaf) {
      const last = places.map((place) => ({ ...place, round: place.round + times - 1 }));
      const state = new PathState(last.flatMap(placesAfter), last.some(endsAll), open);
      return { leaf, state, reach: places.length === 1 ? reachOf(round - 1, leaf) : 1 };
    }
    if (!open || !accepts(open.wildcard)) return undefined;
    const state = open.mode === "suffix" ? new PathState([], this.isEnd, open) : this;
    return { leaf: open.wildcard, state, reach: state === this ? Infinity : 1 };
  }

  forget(): ContentState {
    return this;
  }
}

/** How often each part of an xs:all occurred. */
interface Counts {
  /** In the order of the leaves; undefined for one that is forgotten. */
  each: (number | undefined)[];
  /** Whether anything that is forgotten occurred. */
  isUsed: boolean;
  /** Whether anything that is forgotten occurred too little. */
  isShort: boolean;
  /** Whether only open content can follow. */
  isClosed: boolean;
}

/**
 * In an xs:all, whose parts occur in any order. Each child goes to the first one that fits and has room: two elements, or
 * two wildcards, never compete (Structures 1.1, 3.8.6.4), so no other choice is better.
 */
class AllState implements ContentState {
  constructor(
    private model: ContentModel,
    private leaves: Particle[],
    private counts: Counts,
  ) {}

  get isEnd(): boolean {
    const { each, isUsed, isShort } = this.counts;
    const isAbsent = this.model.min === 0 && !isUsed && each.every((count) => !count);
    return (
      isAbsent || (!isShort && each.every((n, i) => n === undefined || n >= this.leaves[i].min))
    );
  }

  get canEnd(): boolean {
    return !this.counts.isClosed || this.isEnd;
  }

  get key(): string {
    const { each, isUsed, isShort, isClosed } = this.counts;
    return [isUsed, isShort, isClosed, ...each].join();
  }

  take(accepts: Accepts, times = 1): Taken | undefined {
    const { each, isClosed } = this.counts;
    const { open } = this.model;
    const index = isClosed
      ? -1
      : this.leaves.findIndex((leaf, i) => (each[i] ?? Infinity) < leaf.max && accepts(leaf));
    if (index >= 0) {
      const leaf = this.leaves[index];
      const count = each[index] ?? 0;
      const next = [...each];
      next[index] = cappedCount(count + times, leaf);
      return { leaf, state: this.with({ each: next }), reach: reachOf(count, leaf) };
    }
    if (!open || !accepts(open.wildcard)) return undefined;
    const isLast = open.mode === "suffix";
    const reach = isClosed === isLast ? Infinity : 1;
    return { leaf: open.wildcard, state: this.with({ isClosed: isLast }), reach };
  }

  forget(forgotten: Set<Particle>): ContentState {
    const { each, isUsed, isShort } = this.counts;
    const isForgotten = (i: number): boolean => forgotten.has(this.leaves[i]);
    return this.with({
      each: each.map((count, i) => (isForgotten(i) ? undefined : count)),
      isUsed: isUsed || each.some((count, i) => isForgotten(i) && Boolean(count)),
      isShort:
        isShort || each.some((n, i) => isForgotten(i) && n !== undefined && n < this.leaves[i].min),
    });
  }

  private with(changes: Partial<Counts>): AllState {
    return new AllState(this.model, this.leaves, { ...this.counts, ...changes });
  }
}

/** The state before the first child. An xs:all is the whole model, or is not in it. */
export const startOf = (model: ContentModel): ContentState => {
  if (model.kind !== "all")
    return new PathState(entriesOf(model, 0), isEmptiable(model), model.open);
  const leaves = elementsFirst(model.parts);
  const each = leaves.map(() => 0);
  return new AllState(model, leaves, { each, isUsed: false, isShort: false, isClosed: false });
};
