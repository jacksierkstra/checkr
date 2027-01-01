import { Definitions, localNameOf } from "@lib/xsd/checks/definitions.js";
import {
  ContentModel,
  Particle,
  leavesOf,
  wildcardConstraintOf,
} from "@lib/xsd/checks/particles.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import {
  NameConstraint,
  allowsName,
  distinctNamespaces,
} from "@lib/xsd/utils/attributeWildcard.js";

/** An element name, or one that stands for all names that two content models treat alike. */
export interface Name {
  key: string;
  namespace: string;
  localName: string;
}

const nameOf = ({ namespace, localName }: Omit<Name, "key">): string => `${namespace} ${localName}`;

/** Which names each xs:element and xs:any accepts. */
export type Accepted = Map<Particle, Set<Name>>;

/** What stands for the names in a namespace that neither model mentions. It is no name in XML. */
const ANY_OTHER = "*";

/** The names that the wildcards of two models treat in their own way, when `isKnown` tells those that their elements have. */
const wildcardNames = (
  constraints: NameConstraint[],
  definitions: Definitions,
  isKnown: (name: Omit<Name, "key">) => boolean,
): Omit<Name, "key">[] => {
  if (constraints.length === 0) return [];
  const names = constraints.flatMap(({ excludes }) => excludes.names);
  const isNamed = (name: Omit<Name, "key">): boolean =>
    names.some((other) => nameOf(other) === nameOf(name));
  // One of each namespace that `##defined` keeps out, and nothing else does; the others are like it
  const globals = definitions.nodes
    .filter((node) => node.localName === "element" && definitions.isGlobal(node))
    .map((node) => ({
      namespace: definitions.targetNamespaceAt(node),
      localName: localNameOf(node),
    }))
    .filter((name) => !isKnown(name) && !isNamed(name));
  return [
    ...names,
    ...new Map(globals.map((name) => [name.namespace, name])).values(),
    ...distinctNamespaces(constraints).map((namespace) => ({ namespace, localName: ANY_OTHER })),
  ];
};

/** Finds the names to compare two content models by, and which of their parts accept them. */
export const namesIn = (
  models: ContentModel[],
  definitions: Definitions,
  substitutions: Substitutions,
): { names: Name[]; accepted: Accepted } => {
  const names = new Map<string, Name>();
  const add = (namespace: string, localName: string): void => {
    const key = nameOf({ namespace, localName });
    names.set(key, names.get(key) ?? { key, namespace, localName });
  };
  const elements = models.flatMap(leavesOf).filter(({ kind }) => kind === "element");
  for (const { node } of elements)
    for (const match of substitutions.matchesOf(node).values())
      add(match.namespace, localNameOf(match.node));

  const constraints = models.flatMap((model) => {
    const leaves = leavesOf(model);
    const isSibling = substitutions.siblingsIn(leaves);
    return [...leaves, ...(model.open ? [model.open.wildcard] : [])]
      .filter(({ kind }) => kind === "any")
      .map((any): [Particle, NameConstraint] => [
        any,
        wildcardConstraintOf(any.node, model, definitions, isSibling),
      ]);
  });
  const isKnown = (name: Omit<Name, "key">): boolean => names.has(nameOf(name));
  const limits = constraints.map(([, constraint]) => constraint);
  for (const { namespace, localName } of wildcardNames(limits, definitions, isKnown))
    add(namespace, localName);

  const all = [...names.values()];
  const acceptedBy = (accepts: (name: Name) => boolean): Set<Name> => new Set(all.filter(accepts));
  const accepted: Accepted = new Map([
    ...elements.map((element): [Particle, Set<Name>] => {
      const matches = substitutions.matchesOf(element.node);
      return [element, acceptedBy(({ key }) => matches.has(key))];
    }),
    ...constraints.map(([any, constraint]): [Particle, Set<Name>] => [
      any,
      acceptedBy(({ namespace, localName }) => allowsName(constraint, namespace, localName)),
    ]),
  ]);
  return { names: all, accepted };
};

/** Puts names together that one xs:element accepts, as by a substitution group: they share what it has room for. */
export const groupsOf = (names: Name[], leaves: Particle[], accepted: Accepted): Name[][] => {
  let groups = names.map((name) => [name]);
  for (const leaf of leaves) {
    const own = accepted.get(leaf)!;
    if (leaf.kind === "any" || own.size < 2) continue;
    const isShared = (group: Name[]): boolean => group.some((name) => own.has(name));
    groups = [groups.filter(isShared).flat(), ...groups.filter((group) => !isShared(group))];
  }
  return groups;
};
