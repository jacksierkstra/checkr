import { Accepts, ContentMatch, isLeaf } from "@lib/validator/contentMatch.js";
import { ContentModel, Particle } from "@lib/xsd/checks/particles.js";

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

/**
 * Matches the children of an element with its content model from first to last, as XSD 1.1 does where an xs:element and an
 * xs:any compete (Structures 1.1, 3.8.4.2). The xs:element takes the child, also when only the xs:any would let the
 * rest fit. An xs:all does not occur in the model. Open content takes each child that no particle can take (3.4.4.3).
 */
export const matchPath = (model: ContentModel, count: number, accepts: Accepts): ContentMatch => {
  const { open } = model;
  const particles = new Array<Particle | undefined>(count).fill(undefined);
  let options = entriesOf(model, 0);
  let isValid = isEmptiable(model);
  for (let i = 0; i < count; i++) {
    const fitting = options.filter(({ particle }) => accepts(particle, i));
    const elements = fitting.filter(({ particle }) => particle.kind === "element");
    const places = withoutWorse(elements.length > 0 ? elements : fitting);
    if (places.length === 0) {
      if (!open || !accepts(open.wildcard, i)) return { isValid: false, particles };
      particles[i] = open.wildcard;
      if (open.mode === "suffix") options = [];
      continue;
    }
    particles[i] = places[0].particle;
    options = places.flatMap(placesAfter);
    isValid = places.some(endsAll);
  }
  return { isValid, particles };
};
