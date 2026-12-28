import { ValidationError } from "@lib/types/validation.js";
import { Ambiguities } from "@lib/xsd/checks/ambiguity.js";
import { Definitions, Type, childrenOf, localNameOf } from "@lib/xsd/checks/definitions.js";
import { Particle, contentModelOf, particleOf } from "@lib/xsd/checks/particles.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";

const partsWithin = (particle: Particle): Particle[] =>
  particle.parts.flatMap((part) => [part, ...partsWithin(part)]);

/** Structures 1.0, 3.8.6: All Group Limited. The structure of the schema covers the rest of that rule. */
const misplacedAll = (model: Particle): Particle[] => [
  ...(model.kind === "all" && model.max > 1 ? [model] : []),
  ...partsWithin(model).filter(({ kind }) => kind === "all"),
];

/** Structures 1.0, 3.8.6: Element Declarations Consistent. */
const inconsistentElements = (model: Particle, substitutions: Substitutions): Particle[] => {
  const types = new Map<string, Type>();
  return partsWithin(model).filter((particle) => {
    if (particle.kind !== "element") return false;
    return [...substitutions.matchesOf(particle.node)].some(([name, { type }]) => {
      const other = types.get(name);
      types.set(name, other ?? type);
      return other !== undefined && type !== undefined && other !== type;
    });
  });
};

/** Reports each content model that breaks a rule of Structures 1.0, 3.8.6. */
export const checkContentModels = (definitions: Definitions): ValidationError[] => {
  const substitutions = new Substitutions(definitions);
  // One error for each node: a type has the content of its base and of groups as well
  const errors = new Map<Element, ValidationError>();
  const report = ({ kind, node }: Particle, reason: string): void => {
    const name = kind === "element" ? localNameOf(node) : node.localName;
    if (!errors.has(node)) errors.set(node, invalid(`${tagOf(node)} ${reason}.`, name));
  };
  const check = (model: Particle): void => {
    const misplaced = misplacedAll(model);
    for (const all of misplaced) report(all, "must be the whole content of a type, and occur once");
    if (misplaced.length > 0) return;
    for (const element of inconsistentElements(model, substitutions))
      report(element, "has another type than an element with the same name next to it");
    new Ambiguities(substitutions, (particle, other) =>
      report(particle, `is ambiguous: an element that it matches can also be ${tagOf(other.node)}`),
    ).check(model);
  };

  for (const node of definitions.nodes) {
    const isGroup = node.localName === "group" && node.parentNode === definitions.root;
    const model = isGroup
      ? particleOf(childrenOf(node)[0], definitions)
      : contentModelOf(node, definitions);
    if (model) check(model);
  }
  return [...errors.values()];
};
