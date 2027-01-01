import { ValidationError } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { Alternatives } from "@lib/xsd/checks/alternatives.js";
import { Ambiguities } from "@lib/xsd/checks/ambiguity.js";
import { Definitions, childrenOf, derivationOf, localNameOf } from "@lib/xsd/checks/definitions.js";
import {
  ContentModel,
  Particle,
  contentModelOf,
  particleOf,
  processContentsOf,
  wildcardConstraintOf,
} from "@lib/xsd/checks/particles.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { Match, Substitutions } from "@lib/xsd/checks/substitutions.js";
import { NameTest, allowsName } from "@lib/xsd/utils/attributeWildcard.js";

const partsWithin = (particle: Particle): Particle[] =>
  particle.parts.flatMap((part) => [part, ...partsWithin(part)]);

/**
 * Structures 1.0, 3.8.6, and 1.1, 3.8.6.2: All Group Limited. The structure of the schema covers the rest of that rule, and a
 * content model has an xs:all that may be in another one, or extend it, as one with that.
 */
const misplacedAll = (model: Particle): Particle[] => [
  ...(model.kind === "all" && model.max > 1 ? [model] : []),
  ...partsWithin(model).filter(({ kind }) => kind === "all"),
];

/** The groups of another kind that an xs:all gets by an xs:group. */
const misplacedGroups = ({ kind, parts }: Particle): Particle[] =>
  parts.flatMap((part) => [
    ...(kind === "all" && (part.kind === "choice" || part.kind === "sequence") ? [part] : []),
    ...misplacedGroups(part),
  ]);

/** Structures 1.0, 3.8.6: Element Declarations Consistent. In 1.1 the alternatives count as well. */
const inconsistentElements = (
  model: Particle,
  substitutions: Substitutions,
  alternatives: Alternatives,
): Particle[] => {
  const known = new Map<string, Match>();
  return partsWithin(model).filter((particle) => {
    if (particle.kind !== "element") return false;
    return [...substitutions.matchesOf(particle.node)].some(([name, match]) => {
      if (!match.type) return false;
      const other = known.get(name);
      if (!other) known.set(name, match);
      return (
        other !== undefined &&
        (other.type !== match.type || !alternatives.areSame(other.node, match.node))
      );
    });
  });
};

/** Structures 1.1, 3.8.6.3: the elements with other alternatives than the global one with their name, which a wildcard accepts. */
const conflictsWithWildcard = (
  model: ContentModel,
  definitions: Definitions,
  substitutions: Substitutions,
  alternatives: Alternatives,
): Particle[] => {
  const parts = partsWithin(model);
  const elements = parts.filter(({ kind }) => kind === "element");
  const isSibling: NameTest = (namespace, localName) =>
    elements.some(({ node }) => substitutions.matchesOf(node).has(`${namespace} ${localName}`));
  const wildcards = [...parts, ...(model.open ? [model.open.wildcard] : [])]
    .filter(({ kind, node }) => kind === "any" && processContentsOf(node) !== "skip")
    .map(({ node }) => wildcardConstraintOf(node, model, definitions, isSibling));
  return elements.filter((element) =>
    [...substitutions.matchesOf(element.node).values()].some(({ node, namespace }) => {
      const name = localNameOf(node);
      const global = definitions.global("element", namespace, name);
      return (
        global !== undefined &&
        !alternatives.areSame(node, global) &&
        wildcards.some((constraint) => allowsName(constraint, namespace, name))
      );
    }),
  );
};

/** Structures 1.1, 3.4.6.2: an extension cannot keep to the end what its base accepts anywhere. Its wildcard has that of its base. */
const narrowsOpenContent = (
  type: Element,
  { open }: ContentModel,
  definitions: Definitions,
): boolean =>
  open?.mode === "suffix" &&
  derivationOf(type)?.localName === "extension" &&
  contentModelOf(definitions.baseOf(type), definitions)?.open?.mode === "interleave";

const MISPLACED_ALL: Record<XsdVersion, string> = {
  "1.0": "must be the whole content of a type, and occur once",
  "1.1":
    "must be the whole content of a type and occur once, and can only extend an xs:all with the same minOccurs",
};

/** Reports each content model that breaks a rule of Structures 1.0, 3.8.6. */
export const checkContentModels = (
  definitions: Definitions,
  substitutions: Substitutions,
  alternatives: Alternatives,
): ValidationError[] => {
  // One error for each node: a type has the content of its base and of groups as well
  const errors = new Map<Element, ValidationError>();
  const report = ({ kind, node }: Particle, reason: string): void => {
    const name = kind === "element" ? localNameOf(node) : node.localName;
    if (!errors.has(node)) errors.set(node, invalid(`${tagOf(node)} ${reason}.`, name));
  };
  const check = (model: ContentModel): void => {
    const [misplaced, groups] = [misplacedAll(model), misplacedGroups(model)];
    for (const all of misplaced) report(all, MISPLACED_ALL[definitions.xsdVersion]);
    for (const group of groups) report(group, "cannot be in an xs:all");
    if (misplaced.length + groups.length > 0) return;
    for (const element of inconsistentElements(model, substitutions, alternatives))
      report(
        element,
        "has another type or other alternatives than an element with the same name next to it",
      );
    for (const element of conflictsWithWildcard(model, definitions, substitutions, alternatives))
      report(element, "has other alternatives than the global element that an xs:any accepts here");
    new Ambiguities(definitions, substitutions, (particle, other) =>
      report(particle, `is ambiguous: an element that it matches can also be ${tagOf(other.node)}`),
    ).check(model);
  };

  for (const node of definitions.nodes) {
    const isGroup = node.localName === "group" && node.parentNode === definitions.root;
    const model = isGroup
      ? particleOf(childrenOf(node)[0], definitions)
      : contentModelOf(node, definitions);
    if (!model) continue;
    check(model);
    if (narrowsOpenContent(node, model, definitions))
      report({ ...model, node }, "has open content at the end, but its base has it anywhere");
  }
  return [...errors.values()];
};
