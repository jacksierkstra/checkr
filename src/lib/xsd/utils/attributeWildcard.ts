import { targetNamespaceOf } from "@lib/xsd/utils/nodes.js";

/** How strictly a wildcard checks what it allows, by its `processContents`. */
export const PROCESS_STRENGTH = { skip: 0, lax: 1, strict: 2 };

export type ProcessContents = keyof typeof PROCESS_STRENGTH;

/** Says something about a namespace and a local name. */
export type NameTest = (namespace: string, localName: string) => boolean;

/** Without fields there is no wildcard; with `allowAnyAttribute: false` there is one that allows nothing. */
export interface AttributeWildcard {
  allowAnyAttribute?: boolean;
  anyAttributeProcessContents?: ProcessContents;
  /** Allows every namespace when it is undefined. */
  anyAttributeNamespace?: string;
  /** The names in those namespaces that it does not allow. */
  excludes?: NameTest;
}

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

/** Whether a wildcard allows an attribute. */
export const allowsAttribute = (
  { allowAnyAttribute, anyAttributeNamespace, excludes }: AttributeWildcard,
  namespace: string,
  localName: string,
): boolean =>
  Boolean(allowAnyAttribute) &&
  includesNamespace(anyAttributeNamespace, namespace) &&
  !excludes?.(namespace, localName);

/** Structures 1.0, 3.10.6. One schema has one target namespace, so two ##other are always the same. */
export const intersect = (a?: string, b?: string): string | undefined => {
  if (a === undefined || a === b) return b;
  if (b === undefined) return a;
  const [list, other] = a.startsWith("##other:") ? [b, a] : [a, b];
  return tokensOf(list)
    .filter((token) => includesNamespace(other, token === "##local" ? null : token))
    .join(" ");
};

/** The wildcard that allows what all of these allow, with the processContents of the first. */
export const intersectWildcards = (wildcards: AttributeWildcard[]): AttributeWildcard => {
  if (wildcards.length === 0) return {};
  const namespace = wildcards.map((wildcard) => wildcard.anyAttributeNamespace).reduce(intersect);
  return {
    allowAnyAttribute: namespace !== "",
    anyAttributeProcessContents: wildcards[0].anyAttributeProcessContents,
    anyAttributeNamespace: namespace,
    excludes: wildcards.some(({ excludes }) => excludes)
      ? (...name) => wildcards.some(({ excludes }) => excludes?.(...name))
      : undefined,
  };
};

/**
 * Whether no wildcard can allow what these two allow together (Structures 1.0, 3.10.6: Attribute Wildcard Union, 5.3). That
 * is so for ##other next to a list with ##local and without the target namespace.
 */
export const hasNoUnion = (a: AttributeWildcard, b: AttributeWildcard): boolean => {
  const constraints = [a, b].map(({ anyAttributeNamespace = "" }) => anyAttributeNamespace);
  const other = constraints.find((constraint) => constraint.startsWith("##other:"));
  const list = constraints.find((constraint) => tokensOf(constraint).includes("##local"));
  const targetNs = other?.slice("##other:".length);
  return Boolean(targetNs) && list !== undefined && !tokensOf(list).includes(targetNs!);
};

/** The wildcard of an extension: it allows what its own or that of its base allows (Structures 1.0, 3.4.2). */
export const extendWildcard = (
  own: AttributeWildcard,
  base: AttributeWildcard,
): AttributeWildcard => {
  const both = own.allowAnyAttribute && base.allowAnyAttribute;
  if (!both) return own.allowAnyAttribute || base.allowAnyAttribute === undefined ? own : base;
  const namespaces = [own.anyAttributeNamespace, base.anyAttributeNamespace];
  return {
    allowAnyAttribute: true,
    anyAttributeProcessContents: own.anyAttributeProcessContents,
    anyAttributeNamespace: namespaces.includes(undefined) ? undefined : namespaces.join(" "),
    excludes:
      own.excludes || base.excludes
        ? (...name) => !allowsAttribute(own, ...name) && !allowsAttribute(base, ...name)
        : undefined,
  };
};

/** Whether a wildcard allows no namespace that the other does not. */
export const isWithin = (own: AttributeWildcard, base: AttributeWildcard, targetNs: string) => {
  const allowed = base.anyAttributeNamespace;
  if (allowed === undefined) return true;
  const everyNamespace = `##other:${targetNs} ##local ${targetNs}`;
  return tokensOf(own.anyAttributeNamespace ?? everyNamespace).every(
    (token) =>
      tokensOf(allowed).includes(token) ||
      (!token.startsWith("##") && includesNamespace(allowed, token)),
  );
};
