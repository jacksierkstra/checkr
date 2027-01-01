import { Particle } from "@lib/xsd/checks/particles.js";

/** Whether an xs:element or xs:any accepts the child at an index. */
export type Accepts = (particle: Particle, index: number) => boolean;

export interface ContentMatch {
  isValid: boolean;
  /** The xs:element or xs:any that each child matched; undefined for a child behind a mistake. */
  particles: (Particle | undefined)[];
}

export const isLeaf = ({ kind }: Particle): boolean => kind === "element" || kind === "any";

/** The xs:element and xs:any particles in a content model, in order. */
export const leavesOf = (particle: Particle): Particle[] =>
  isLeaf(particle) ? [particle] : particle.parts.flatMap(leavesOf);

const merge = (positions: number[][]): number[] =>
  positions.length === 1 ? positions[0] : [...new Set(positions.flat())].sort((a, b) => a - b);

/**
 * Finds where a particle can end when it starts at any of a number of positions between the children. It tracks all
 * positions at once, so it never goes back. The particle that a child matches is certain: a content model in which it
 * is not breaks a rule of XSD (Structures 1.0, 3.8.6: Unique Particle Attribution). XSD 1.1 lets an xs:element and an
 * xs:any compete; `matchPath` handles those.
 */
class Matcher {
  readonly particles: (Particle | undefined)[];

  constructor(
    private count: number,
    private accepts: Accepts,
  ) {
    this.particles = new Array<Particle | undefined>(count).fill(undefined);
  }

  /** `starts` is in order, without doubles; so is the result. */
  endsOf(particle: Particle, starts: number[]): number[] {
    if (starts.length === 0) return starts;
    if (isLeaf(particle))
      return merge(this.runsOf(starts).map((run) => this.leafEnds(particle, run)));

    const { min, max } = particle;
    let ends = starts;
    for (let round = 0; round < min && ends.length > 0; round++) {
      const next = this.onceEnds(particle, ends);
      if (next.length === ends.length && next.every((end, i) => end === ends[i])) break;
      ends = next;
    }
    // An end that was found before had more rounds left
    const all = new Set(ends);
    for (let round = min; round < max && ends.length > 0; round++) {
      ends = this.onceEnds(particle, ends).filter((end) => !all.has(end));
      ends.forEach((end) => all.add(end));
    }
    return all.size === 1 ? [...all] : [...all].sort((a, b) => a - b);
  }

  private fits(particle: Particle, index: number): boolean {
    if (index >= this.count || !this.accepts(particle, index)) return false;
    this.particles[index] ??= particle;
    return true;
  }

  private onceEnds({ kind, parts }: Particle, starts: number[]): number[] {
    if (kind === "choice") return merge(parts.map((part) => this.endsOf(part, starts)));
    if (kind === "all") return merge(starts.map((start) => this.allEnds(parts, start)));
    return parts.reduce((ends, part) => this.endsOf(part, ends), starts);
  }

  /** Each part of an xs:all occurs at most once, in any order. */
  private allEnds(parts: Particle[], start: number): number[] {
    const left = new Set(parts);
    let end = start;
    for (;;) {
      const next = [...left].find((part) => this.fits(part, end));
      if (!next) break;
      left.delete(next);
      end++;
    }
    return [...left].some(({ min }) => min > 0) ? [] : [end];
  }

  /** Splits the starts in runs that follow each other directly. */
  private runsOf(starts: number[]): number[][] {
    if (starts.length === 1) return [starts];
    const runs: number[][] = [];
    for (const start of starts) {
      const run = runs.at(-1);
      if (run?.at(-1) === start - 1) run.push(start);
      else runs.push([start]);
    }
    return runs;
  }

  /** The ends of an xs:element or xs:any that starts at each position of a run. */
  private leafEnds(particle: Particle, run: number[]): number[] {
    const { min, max } = particle;
    const last = run[run.length - 1];
    const ends: number[] = [];
    /** The first start from which every child so far matches. */
    let first = run[0];
    for (let end = first; ; end++) {
      if (Math.max(first, end - max) <= Math.min(last, end - min)) ends.push(end);
      if (end >= last + max) break;
      if (this.fits(particle, end)) continue;
      if (end >= last) break;
      first = end + 1;
    }
    return ends;
  }
}

/** Matches the children of an element with its content model, in order. */
export const matchContent = (model: Particle, count: number, accepts: Accepts): ContentMatch => {
  const matcher = new Matcher(count, accepts);
  return { isValid: matcher.endsOf(model, [0]).includes(count), particles: matcher.particles };
};
