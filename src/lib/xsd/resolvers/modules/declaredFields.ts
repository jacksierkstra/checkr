import { XSDElement, XSDFacets } from "@lib/types/xsd.js";
import { FACET_FIELDS } from "@lib/xsd/pipeline/steps/facetParser.js";

/** What an element declares next to its type. The base type must not replace it. */
const DECLARATION_FIELDS = [
  "form",
  "block",
  "final",
  "nillable",
  "default",
  "fixed",
  "inAll",
  "optionalAll",
  "hasAnonymousType",
  "identityConstraints",
] as const satisfies readonly (keyof XSDElement)[];

/** What a simple type is, next to its built-in base type. */
const SIMPLE_TYPE_FIELDS = [
  ...FACET_FIELDS,
  "listItemType",
  "listItemFacets",
  "unionMemberTypes",
  "unionInlineMembers",
  "measuredAs",
] as const satisfies readonly (keyof XSDElement)[];

type SimpleType = Pick<XSDElement, (typeof SIMPLE_TYPE_FIELDS)[number]>;

/** The xs:anyAttribute of a complex type. */
const ATTRIBUTE_WILDCARD_FIELDS = [
  "allowAnyAttribute",
  "anyAttributeProcessContents",
  "anyAttributeNamespace",
] as const satisfies readonly (keyof XSDElement)[];

const definedFields = <T extends object, K extends keyof T>(
  source: T,
  fields: readonly K[],
): Partial<Pick<T, K>> =>
  Object.fromEntries(
    fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]),
  ) as Partial<Pick<T, K>>;

export const declaredFields = (element: XSDElement): Partial<XSDElement> =>
  definedFields(element, DECLARATION_FIELDS);

export const simpleTypeFields = (type: SimpleType): SimpleType =>
  definedFields(type, SIMPLE_TYPE_FIELDS);

export const attributeWildcardFields = (type: XSDElement): Partial<XSDElement> =>
  definedFields(type, ATTRIBUTE_WILDCARD_FIELDS);

export const facetFields = (source: XSDFacets): XSDFacets => definedFields(source, FACET_FIELDS);
