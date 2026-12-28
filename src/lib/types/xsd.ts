/** A numeric facet bound: a bigint when it is an integer that a number cannot hold exactly. */
export type NumericValue = number | bigint;

export interface XSDSchema {
  targetNamespace?: string;
  elementFormDefault?: "qualified" | "unqualified";
  attributeFormDefault?: "qualified" | "unqualified";
  blockDefault?: string;
  finalDefault?: string;
  elements: XSDElement[];
  types: { [typeName: string]: XSDElement }; // Global xs:complexType and xs:simpleType definitions
  /** Global xs:group definitions, each with its content in `children` and `choices`, and as one `content` */
  groups?: { [name: string]: XSDElement };
  /** Global xs:attributeGroup definitions, each with its `attributes` and its own xs:anyAttribute */
  attributeGroups?: { [name: string]: XSDElement };
  /** Top-level xs:attribute declarations, keyed by name */
  globalAttributes?: { [name: string]: XSDAttribute };
  /** xs:notation declarations, stored as a set of declared notation names */
  notations?: string[];
}

/** What an xs:list or xs:union consists of */
export interface XSDVariety {
  listItemType?: string;
  /** The facets of an inline xs:simpleType inside xs:list; `listItemType` is its base */
  listItemFacets?: XSDFacets;
  unionMemberTypes?: string[];
  /** Inline xs:simpleType members inside xs:union (anonymous types) */
  unionInlineMembers?: Array<XSDFacets & { type?: string }>;
}

export interface XSDElement extends XSDVariety {
  name: string;
  namespace?: string;
  type?: string;
  /** The named type in the declaration, when `type` was replaced by the built-in type behind it */
  declaredType?: string;
  /**
   * What a named type derives from. An element whose inline type derives from a named one has it too:
   * its own for an xs:simpleContent extension, otherwise that of the base type.
   */
  derivation?: XSDDerivation;
  minOccurs?: number;
  maxOccurs?: number | "unbounded";
  attributes?: XSDAttribute[];
  children?: XSDElement[];
  form?: "qualified" | "unqualified";
  block?: string;
  final?: string;
  enumeration?: string[];
  choices?: XSDChoice[];
  /** Only set on an xs:group definition: `children` and `choices` in their order, as a sequence */
  content?: XSDChoice;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  length?: number;
  extension?: XSDExtension;
  restriction?: XSDRestriction;
  abstract?: boolean;
  /** True for mixed="true" and for xs:anyType: text may stand next to elements */
  mixed?: boolean;
  nillable?: boolean;
  /** True for xs:anyType and an xs:complexType without xs:simpleContent: the element has no simple value */
  complexContent?: boolean;
  /** The base of a restriction, when the schema does not define it */
  measuredAs?: string;
  /** When set, this element is a placeholder for a globally declared element with this name */
  ref?: string;
  /** When set, this element is a placeholder for a globally declared group with this name */
  groupRef?: string;
  /** When set, this element is a member of the substitution group with this head element name */
  substitutionGroup?: string;
  /** Elements that may substitute this element (populated at resolution time) */
  allowedSubstitutes?: XSDElementName[];
  /** Elements that are blocked from substituting this element */
  blockedSubstitutes?: XSDElementName[];
  /** True when this element was declared inside xs:all (order-independent) */
  inAll?: boolean;
  /** True when that xs:all is optional: it is absent as a whole, or `minOccurs` applies */
  optionalAll?: boolean;
  /** Every xs:any in the element's content model, wherever it stands; absent without one */
  wildcards?: XSDWildcard[];
  /**
   * True when the element's schema includes xs:anyAttribute (wildcard attributes allowed). False when a
   * restriction drops the one of its base, or when the wildcards of the type have no namespace in common:
   * undeclared attributes are then rejected, even without any declared.
   */
  allowAnyAttribute?: boolean;
  /** processContents value from xs:anyAttribute — "strict" validates against declarations, "lax" validates if found */
  anyAttributeProcessContents?: "strict" | "lax" | "skip";
  /** namespace constraint from xs:anyAttribute — a list of "##local", "##other:{targetNS}" and URIs; absent for "##any" */
  anyAttributeNamespace?: string;
  whiteSpace?: "preserve" | "replace" | "collapse";
  /** xs:notation names declared in the schema, propagated to each element for NOTATION type validation */
  notations?: string[];
  /** Default value for this element (used when element is absent) */
  default?: string;
  /** Fixed value constraint — element content must equal this if present */
  fixed?: string;
  /** Marks a derivation that is blocked by block/final rules */
  derivationBlocked?: "extension" | "restriction" | "substitution";
  /** True when an element declares its type in place, simple or complex: no other type derives from it */
  hasAnonymousType?: boolean;
  // Numeric constraints that can be applied directly to elements
  minInclusive?: NumericValue;
  maxInclusive?: NumericValue;
  minExclusive?: NumericValue;
  maxExclusive?: NumericValue;
  totalDigits?: number;
  fractionDigits?: number;
  identityConstraints?: XSDIdentityConstraint[];
}

/** An xs:any */
export interface XSDWildcard {
  /** "strict" validates against a global declaration, "lax" does so if there is one */
  processContents: "strict" | "lax" | "skip";
  /** A list of "##local", "##other:{targetNS}" and URIs; absent for "##any" */
  namespace?: string;
}

export type XSDElementName = Pick<XSDElement, "name" | "namespace">;

export interface XSDDerivation {
  base: string;
  method: "extension" | "restriction";
  /** True for a complex type with xs:simpleContent */
  simpleContent?: boolean;
}

export interface XSDExtension {
  base: string;
  /** True for xs:simpleContent: only the attributes of the base are inherited, its value type is not */
  simpleContent?: boolean;
  children?: XSDElement[];
  choices?: XSDChoice[];
  wildcards?: XSDWildcard[];
  attributes?: XSDAttribute[];
}

/** The facets of a simple type */
export interface XSDFacets {
  enumeration?: string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  length?: number;
  minInclusive?: NumericValue;
  maxInclusive?: NumericValue;
  minExclusive?: NumericValue;
  maxExclusive?: NumericValue;
  totalDigits?: number;
  fractionDigits?: number;
  whiteSpace?: "preserve" | "replace" | "collapse";
}

export interface XSDRestriction extends XSDFacets {
  base: string;
  /** Children parsed from xs:complexContent > xs:restriction content model */
  children?: XSDElement[];
  /** Choices parsed from xs:complexContent > xs:restriction content model */
  choices?: XSDChoice[];
  wildcards?: XSDWildcard[];
  /** Attributes declared in the restriction; the base attributes it does not mention are inherited */
  attributes?: XSDAttribute[];
}

export interface XSDAttribute extends XSDVariety {
  name: string;
  namespace?: string;
  /** Absent for an inline xs:list or xs:union */
  type?: string;
  form?: "qualified" | "unqualified";
  use?: "required" | "optional" | "prohibited";
  fixed?: string;
  default?: string;
  /** When set, this attribute is a placeholder for a globally declared attribute with this name */
  ref?: string;
  /** When set, this attribute is a placeholder for a globally declared attributeGroup with this name */
  attributeGroupRef?: string;
  /** What `builtinBase` gives for `type`, or `LIST_TYPE` for an inline list; decides the whitespace rule and what a length facet counts */
  measuredAs?: string;
  enumeration?: string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  length?: number;
  minInclusive?: NumericValue;
  maxInclusive?: NumericValue;
  minExclusive?: NumericValue;
  maxExclusive?: NumericValue;
  totalDigits?: number;
  fractionDigits?: number;
  whiteSpace?: "preserve" | "replace" | "collapse";
}

export interface XSDIdentityConstraint {
  kind: "key" | "unique" | "keyref";
  name: string;
  refer?: string;
  selector: string;
  fields: string[];
  /** Namespace URI of each prefix used in `selector` and `fields`, as declared in the schema */
  namespaces?: Record<string, string>;
}

/** An index into the `elements` of the surrounding XSDChoice, a group nested in it, or an xs:any */
export type XSDPart = number | XSDModelGroup | "any";

export interface XSDModelGroup {
  minOccurs?: number;
  maxOccurs?: number | "unbounded";
  /** True for an xs:sequence, absent for an xs:choice */
  isSequence?: boolean;
  parts: XSDPart[];
}

/** An xs:choice, or an xs:sequence or reference to a sequence group that has its own occurrence */
export interface XSDChoice extends Omit<XSDModelGroup, "parts"> {
  /** Every element in it, also those in nested groups */
  elements: XSDElement[];
  /** Where the elements stand; only set when a group is nested in this one, and on `XSDElement.content` */
  parts?: XSDPart[];
}
