import { targetNamespaceOf } from "@lib/xsd/utils/nodes.js";

/** How strictly a wildcard checks what it allows, by its `processContents`. */
export const PROCESS_STRENGTH = { skip: 0, lax: 1, strict: 2 };

export type ProcessContents = keyof typeof PROCESS_STRENGTH;

/** Says something about a namespace and a local name. */
export type NameTest = (namespace: string, localName: string) => boolean;

/** What a wildcard of XSD 1.1 keeps out of the namespaces that it names. */
export interface Exclusions {
  namespaces: string[];
  names: { namespace: string; localName: string }[];
  /** What `##defined` keeps out; undefined without that keyword. */
  isDefined?: NameTest;
  /** What `##definedSibling` keeps out; undefined without that keyword. */
  isSibling?: NameTest;
}

export const NO_EXCLUSIONS: Exclusions = { namespaces: [], names: [] };

/** Which names a wildcard allows. */
export interface NameConstraint {
  /** The tokens of its `namespace`. It allows every namespace when it is undefined. */
  namespaces?: string;
  excludes: Exclusions;
}

/** Without fields there is no wildcard; with `allowAnyAttribute: false` there is one that allows nothing. */
export interface AttributeWildcard {
  allowAnyAttribute?: boolean;
  anyAttributeProcessContents?: ProcessContents;
  /** Allows every name when it is undefined. */
  constraint?: NameConstraint;
}

export const ANY_NAME: NameConstraint = { excludes: NO_EXCLUSIONS };

const tokensOf = (constraint: string): string[] => constraint.split(/\s+/).filter(Boolean);

/** The constraint without tokens that depend on the target namespace of the schema. */
const resolveNamespaceTokens = (constraint: string, targetNs: string): string =>
  tokensOf(constraint)
    .map((token) => {
      if (token === "##targetNamespace") return targetNs || "##local";
      return token === "##other" ? `##other:${targetNs}` : token;
    })
    .join(" ");

/** The namespace constraint of an xs:any or xs:anyAttribute, or undefined when it allows every namespace. */
export const namespaceConstraintOf = (wildcard: Element): string | undefined => {
  const constraint = wildcard.getAttribute("namespace");
  if (constraint === null || constraint.trim() === "##any") return undefined;
  const targetNs = targetNamespaceOf(wildcard.ownerDocument.documentElement);
  return resolveNamespaceTokens(constraint, targetNs);
};

/** True when one of the tokens of the constraint includes the namespace; no constraint includes all. */
export const includesNamespace = (constraint: string | undefined, ns?: string | null): boolean =>
  constraint === undefined ||
  tokensOf(constraint).some((token) => {
    if (token === "##local") return !ns;
    if (token.startsWith("##other:")) return !!ns && ns !== token.slice("##other:".length);
    return ns === token;
  });

const allowsNamespace = ({ namespaces, excludes }: NameConstraint, namespace: string): boolean =>
  includesNamespace(namespaces, namespace) && !excludes.namespaces.includes(namespace);

/** Structures 1.1, 3.10.4.2. The keywords in a `notQName` do not count. */
const allowsExpandedName = (
  constraint: NameConstraint,
  namespace: string,
  localName: string,
): boolean =>
  allowsNamespace(constraint, namespace) &&
  !constraint.excludes.names.some(
    (name) => name.localName === localName && name.namespace === namespace,
  );

/** Whether a wildcard with this constraint allows an element or attribute (Structures 1.1, 3.10.4.1). */
export const allowsName = (
  constraint: NameConstraint,
  namespace: string,
  localName: string,
): boolean =>
  allowsExpandedName(constraint, namespace, localName) &&
  !constraint.excludes.isDefined?.(namespace, localName) &&
  !constraint.excludes.isSibling?.(namespace, localName);

/** Whether a wildcard allows an attribute. */
export const allowsAttribute = (
  { allowAnyAttribute, constraint = ANY_NAME }: AttributeWildcard,
  namespace: string,
  localName: string,
): boolean => Boolean(allowAnyAttribute) && allowsName(constraint, namespace, localName);

const OTHER = "##other:";

/** The namespaces, apart from that of no namespace, that the ##other in a constraint stand for all but. */
const othersIn = (constraints: (string | undefined)[]): string[] => [
  ...new Set(
    constraints
      .flatMap((constraint) => tokensOf(constraint ?? ""))
      .filter((token) => token.startsWith(OTHER))
      .map((token) => token.slice(OTHER.length)),
  ),
];

/** Structures 1.0, 3.10.6. Of two ##other it gives one: what the other leaves out is for `excludes`. */
const intersect = (a?: string, b?: string): string | undefined => {
  if (a === undefined || a === b) return b;
  if (b === undefined) return a;
  if (a.startsWith(OTHER) && b.startsWith(OTHER)) return a === OTHER ? b : a;
  const [list, other] = a.startsWith("##other:") ? [b, a] : [a, b];
  return tokensOf(list)
    .filter((token) => includesNamespace(other, token === "##local" ? null : token))
    .join(" ");
};

/** The wildcard that allows what all of these allow, with the processContents of the first. */
export const intersectWildcards = (wildcards: AttributeWildcard[]): AttributeWildcard => {
  if (wildcards.length === 0) return {};
  const constraints = wildcards.map(({ constraint = ANY_NAME }) => constraint);
  const namespaces = constraints.map((constraint) => constraint.namespaces).reduce(intersect);
  const excluded = constraints.map(({ excludes }) => excludes);
  const others = othersIn(constraints.map((constraint) => constraint.namespaces)).filter(Boolean);
  return {
    allowAnyAttribute: namespaces !== "",
    anyAttributeProcessContents: wildcards[0].anyAttributeProcessContents,
    constraint: {
      namespaces,
      excludes: {
        namespaces: [
          ...excluded.flatMap((excludes) => excludes.namespaces),
          ...(others.length > 1 ? others : []),
        ],
        names: excluded.flatMap(({ names }) => names),
        isDefined: excluded.find(({ isDefined }) => isDefined)?.isDefined,
      },
    },
  };
};

/** Whether XSD 1.0 has no wildcard that allows what all of these allow: that is so for ##other of two namespaces (3.10.6). */
export const hasNoIntersection = (wildcards: AttributeWildcard[]): boolean =>
  othersIn(wildcards.map(({ constraint }) => constraint?.namespaces)).filter(Boolean).length > 1;

/** The tokens of two constraints. Two ##other together only leave out what has no namespace. */
const joinNamespaces = (a: string, b: string): string => {
  const tokens = tokensOf(`${a} ${b}`);
  if (othersIn(tokens).length < 2) return tokens.join(" ");
  return [OTHER, ...tokens.filter((token) => !token.startsWith(OTHER))].join(" ");
};

/**
 * Whether XSD 1.0 has no wildcard that allows what these two allow together (Structures 1.0, 3.10.6: Attribute Wildcard
 * Union, 5.3). That is so for ##other next to a list with ##local and without the target namespace.
 */
export const hasNoUnion = (a: AttributeWildcard, b: AttributeWildcard): boolean => {
  const constraints = [a, b].map(({ constraint }) => constraint?.namespaces ?? "");
  const other = constraints.find((constraint) => constraint.startsWith("##other:"));
  const list = constraints.find((constraint) => tokensOf(constraint).includes("##local"));
  const targetNs = other?.slice("##other:".length);
  return Boolean(targetNs) && list !== undefined && !tokensOf(list).includes(targetNs!);
};

/**
 * Structures 1.1, 3.10.6.3. Without `##defined` or `##definedSibling` in both it is not in the union, which then allows
 * names that neither of the two allows.
 */
export const unionOf = (a: NameConstraint, b: NameConstraint): NameConstraint => {
  const sides = [
    { excludes: a.excludes, other: b },
    { excludes: b.excludes, other: a },
  ];
  const isLimited = a.namespaces !== undefined && b.namespaces !== undefined;
  return {
    namespaces: isLimited ? joinNamespaces(a.namespaces!, b.namespaces!) : undefined,
    excludes: {
      namespaces: sides.flatMap(({ excludes, other }) =>
        excludes.namespaces.filter((namespace) => !allowsNamespace(other, namespace)),
      ),
      names: sides.flatMap(({ excludes, other }) =>
        excludes.names.filter(
          ({ namespace, localName }) => !allowsExpandedName(other, namespace, localName),
        ),
      ),
      isDefined: b.excludes.isDefined && a.excludes.isDefined,
      isSibling: b.excludes.isSibling && a.excludes.isSibling,
    },
  };
};

/** The wildcard of an extension: it allows what its own or that of its base allows (Structures 1.0, 3.4.2). */
export const extendWildcard = (
  own: AttributeWildcard,
  base: AttributeWildcard,
): AttributeWildcard => {
  const both = own.allowAnyAttribute && base.allowAnyAttribute;
  if (!both) return own.allowAnyAttribute || base.allowAnyAttribute === undefined ? own : base;
  const { constraint = ANY_NAME } = own;
  return { ...own, constraint: unionOf(constraint, base.constraint ?? ANY_NAME) };
};

/** Each namespace that one of the constraints treats in its own way, and one that stands for all others. */
export const distinctNamespaces = (constraints: NameConstraint[]): string[] => [
  "",
  "##other",
  ...constraints.flatMap(({ namespaces = "", excludes }) => [
    ...tokensOf(namespaces).map((token) => token.replace(/^##(local$|other:)/, "")),
    ...excludes.namespaces,
  ]),
];

/** Whether there is a namespace that both allow. */
export const overlaps = (a: NameConstraint, b: NameConstraint): boolean =>
  distinctNamespaces([a, b]).some(
    (namespace) => allowsNamespace(a, namespace) && allowsNamespace(b, namespace),
  );

/** Whether a constraint allows nothing that the other does not (Structures 1.1, 3.10.6.2). */
export const isWithin = (own: NameConstraint, base: NameConstraint): boolean => {
  const { names, isDefined, isSibling } = base.excludes;
  return (
    distinctNamespaces([own, base]).every(
      (namespace) => !allowsNamespace(own, namespace) || allowsNamespace(base, namespace),
    ) &&
    !names.some(({ namespace, localName }) => allowsExpandedName(own, namespace, localName)) &&
    (!isDefined || own.excludes.isDefined !== undefined) &&
    (!isSibling || own.excludes.isSibling !== undefined)
  );
};
