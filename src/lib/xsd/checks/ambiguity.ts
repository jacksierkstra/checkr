import { Definitions } from "@lib/xsd/checks/definitions.js";
import { constraintOf } from "@lib/xsd/checks/exclusions.js";
import { Particle } from "@lib/xsd/checks/particles.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import { NameConstraint, includesNamespace, overlaps } from "@lib/xsd/utils/attributeWildcard.js";

/** The particles that the next element can match. */
interface Options {
  /** By namespace and name. After different elements, different particles can come next with one name. */
  elements: Map<string, { namespace: string; particles: Set<Particle> }>;
  wildcards: Map<Particle, NameConstraint>;
}

/** What decides whether a content model is ambiguous. It does not grow with minOccurs and maxOccurs. */
interface Summary {
  isEmptiable: boolean;
  /** What can match the first element. */
  first: Options;
  /** What can match one more element where the content may also end. */
  more: Options;
}

const noOptions = (): Options => ({ elements: new Map(), wildcards: new Map() });

const add = (target: Options, options: Options): void => {
  options.elements.forEach(({ namespace, particles }, name) => {
    const all = new Set([...(target.elements.get(name)?.particles ?? []), ...particles]);
    target.elements.set(name, { namespace, particles: all });
  });
  options.wildcards.forEach((constraint, particle) => target.wildcards.set(particle, constraint));
};

/**
 * Reports two particles that can match the same element (Structures 1.0, 3.8.6: Unique Particle Attribution). In 1.1 an
 * xs:element may compete with an xs:any, and wins (Structures 1.1, 3.8.6.4).
 */
export class Ambiguities {
  constructor(
    private definitions: Definitions,
    private substitutions: Substitutions,
    private report: (particle: Particle, other: Particle) => void,
  ) {}

  check(particle: Particle): void {
    this.summaryOf(particle);
  }

  private summaryOf(particle: Particle): Summary {
    const summary = this.onceOf(particle);
    const { first, more } = summary;
    const { min, max } = particle;
    if (max > 1) {
      this.compare(more, first);
      // After a fixed number of rounds no new one can start. That a round can be longer or shorter, so that the
      // number is not certain, as in ((a{1,2} | b){2}, b), is not taken into account: such a model is accepted
      if (min < max || summary.isEmptiable) add(more, first);
    }
    return { first, more, isEmptiable: summary.isEmptiable || min === 0 };
  }

  private onceOf(particle: Particle): Summary {
    switch (particle.kind) {
      case "sequence":
        return this.sequenceOf(particle.parts);
      case "choice":
      case "all":
        return this.alternativesOf(particle);
      default:
        return { isEmptiable: false, first: this.optionsOf(particle), more: noOptions() };
    }
  }

  private optionsOf(particle: Particle): Options {
    const options = noOptions();
    // 1.0 mode does not compare a wildcard with these two of XSD 1.1
    const isCompared =
      this.definitions.xsdVersion === "1.1" ||
      !["notNamespace", "notQName"].some((name) => particle.node.hasAttribute(name));
    if (particle.kind === "any" && isCompared)
      options.wildcards.set(particle, constraintOf(particle.node, this.definitions));
    if (particle.kind === "element")
      this.substitutions
        .matchesOf(particle.node)
        .forEach(({ namespace }, name) =>
          options.elements.set(name, { namespace, particles: new Set([particle]) }),
        );
    return options;
  }

  private sequenceOf(parts: Particle[]): Summary {
    const result: Summary = { isEmptiable: true, first: noOptions(), more: noOptions() };
    for (const part of parts) {
      const { isEmptiable, first, more } = this.summaryOf(part);
      this.compare(result.more, first);
      if (result.isEmptiable) {
        this.compare(result.first, first);
        add(result.first, first);
      }
      if (!isEmptiable) result.more = noOptions();
      else add(result.more, first);
      add(result.more, more);
      result.isEmptiable &&= isEmptiable;
    }
    return result;
  }

  /** The parts of an xs:choice or xs:all: each of them can come first. */
  private alternativesOf({ kind, parts }: Particle): Summary {
    const result: Summary = { isEmptiable: false, first: noOptions(), more: noOptions() };
    const summaries = parts.map((part) => this.summaryOf(part));
    for (const { first, more } of summaries) {
      this.compare(result.first, first);
      add(result.first, first);
      add(result.more, more);
    }
    const isEmptiable = (summary: Summary) => summary.isEmptiable;
    result.isEmptiable =
      kind === "all" ? summaries.every(isEmptiable) : summaries.some(isEmptiable);
    return result;
  }

  /** Reports each option of `next` that matches an element that another particle in `options` matches. */
  private compare(options: Options, next: Options): void {
    const found = (particles: Iterable<Particle>, others: Iterable<Particle>) => {
      for (const particle of particles)
        for (const other of others) if (particle !== other) this.report(particle, other);
    };
    // In 1.1 the element wins, so the two do not compete
    const isAmbiguous = ({ namespaces }: NameConstraint, namespace: string) =>
      this.definitions.xsdVersion === "1.0" && includesNamespace(namespaces, namespace);
    next.elements.forEach(({ namespace, particles }, name) => {
      found(particles, options.elements.get(name)?.particles ?? []);
      options.wildcards.forEach((constraint, wildcard) => {
        if (isAmbiguous(constraint, namespace)) found(particles, [wildcard]);
      });
    });
    next.wildcards.forEach((constraint, wildcard) => {
      options.elements.forEach(({ namespace, particles }) => {
        if (isAmbiguous(constraint, namespace)) found([wildcard], particles);
      });
      options.wildcards.forEach((other, particle) => {
        if (overlaps(constraint, other)) found([wildcard], [particle]);
      });
    });
  }
}
