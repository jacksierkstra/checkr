import { startOf } from "@lib/xsd/checks/contentState.js";
import { ContentModel, Particle, isLeaf } from "@lib/xsd/checks/particles.js";

/** Whether an xs:element or xs:any accepts the child at an index. */
export type Accepts = (particle: Particle, index: number) => boolean;

export interface ContentMatch {
  isValid: boolean;
  /** The xs:element or xs:any that each child matched; undefined for a child behind a mistake. */
  particles: (Particle | undefined)[];
}

const merge = (positions: number[][]): number[] =>
  positions.length === 1 ? positions[0] : [...new Set(positions.flat())].sort((a, b) => a - b);

/**
 * Finds where a particle can end when it starts at any of a number of positions between the children. It tracks all
 * positions at once, so it never goes back. The particle that a child matches is certain: a content model in which it
 * is not breaks a rule of XSD (Structures 1.0, 3.8.6: Unique Particle Attribution). XSD 1.1 lets an xs:element and an
 * xs:any compete; `matchInSteps` handles those, and an xs:all: that is the whole content (3.8.6: All Group Limited).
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
    return parts.reduce((ends, part) => this.endsOf(part, ends), starts);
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

/**
 * Matches the children of an element with its content model from first to last (Structures 1.1, 3.8.4.2). Where an
 * xs:element and an xs:any compete, the xs:element takes the child, also when only the xs:any would let the rest fit.
 * Open content takes each child that no particle can take (3.4.4.3).
 */
export const matchInSteps = (
  model: ContentModel,
  count: number,
  accepts: Accepts,
): ContentMatch => {
  const particles = new Array<Particle | undefined>(count).fill(undefined);
  let state = startOf(model);
  for (let i = 0; i < count; i++) {
    const step = state.take((leaf) => accepts(leaf, i));
    if (!step) return { isValid: false, particles };
    particles[i] = step.leaf;
    state = step.state;
  }
  return { isValid: state.isEnd, particles };
};

/** Matches the children of an element with a content model in which no xs:element and xs:any compete, and without open content. */
export const matchContent = (
  model: ContentModel,
  count: number,
  accepts: Accepts,
): ContentMatch => {
  if (model.kind === "all") return matchInSteps(model, count, accepts);
  const matcher = new Matcher(count, accepts);
  return { isValid: matcher.endsOf(model, [0]).includes(count), particles: matcher.particles };
};
