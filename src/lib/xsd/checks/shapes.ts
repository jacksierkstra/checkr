import { XsdVersion } from "@lib/types/xsdVersion.js";
import { FACET_NAMES } from "@lib/xsd/utils/builtinNames.js";

/** What the schema for schemas (Structures 1.0, appendix A) says about one XSD element. */
export interface Shape {
  /** The attributes without a namespace, by name. */
  attributes: Map<string, { type: string; required: boolean }>;
  /** The content as it is written in the table below. */
  content: string;
  /** Matches the names of the children, each followed by a comma. */
  order: RegExp;
  /** Groups of attributes and children. Of each group there must be exactly one. */
  oneOf: string[][];
  /** Attributes and children that may not be there together with the attribute that is the key. */
  conflicts: [attribute: string, others: string[]][];
}

type Row = [
  names: string,
  attributes: string,
  content?: string,
  /** A comma separates the groups of `oneOf`. */
  rules?: { oneOf?: string; conflicts?: Record<string, string> },
];

const OCCURS = "minOccurs:nonNegativeInteger maxOccurs:occurs";
const VALUE = "default:string fixed:string";
const ATTRIBUTES = "(attribute|attributeGroup)* anyAttribute?";
// The W3C suite takes the last two, of XSD 1.1, for valid in 1.0 as well
const WILDCARD =
  "namespace:wildcard processContents:processContents notNamespace:notNamespace notQName:notQName";
const NOT_BOTH = { conflicts: { namespace: "notNamespace" } };
const MODEL_GROUP = "(all|choice|sequence)";
const PARTICLE = "(group|all|choice|sequence)?";
const PARTICLES = "(element|group|choice|sequence|any)*";
const DEFINITIONS = "simpleType|complexType|group|attributeGroup";
const SCHEMA =
  "targetNamespace:namespace version:token finalDefault:anyDerivation blockDefault:elementBlock " +
  "attributeFormDefault:form elementFormDefault:form";
const INCLUSIONS = "(include|import|redefine|annotation)*";
const DECLARATIONS = `((${DEFINITIONS}|element|attribute|notation) annotation*)*`;
const ELEMENT = `name:NCName type:QName nillable:boolean block:elementBlock ${VALUE}`;
const TYPE_ONCE = { type: "simpleType complexType", default: "fixed" };

/** What only local declarations have in 1.1. It needs a `name`, and no `form` (Structures 1.1, 3.2.3 and 3.3.3). */
const TARGET = "targetNamespace:anyURI";
const TARGET_CONFLICTS = { targetNamespace: "ref form" };

/** What differs between the versions for an xs:element. */
interface ElementParts {
  /** The type of `substitutionGroup`. */
  heads: string;
  /** How often one may occur in an xs:all. */
  occursInAll: string;
  /** The children after the type. */
  afterType?: string;
  /** The attributes of a local one that only this version has, and what they cannot be together with. */
  more?: string;
  conflicts?: Record<string, string>;
}

const elementRows = (parts: ElementParts): Row[] => {
  const { heads, occursInAll, afterType = "", more = "", conflicts } = parts;
  const content = `(simpleType|complexType)? ${afterType} (unique|key|keyref)*`;
  const ref = "type nillable block default fixed form simpleType complexType unique key keyref";
  const local: Row[3] = {
    oneOf: "name ref",
    conflicts: { ...TYPE_ONCE, ...conflicts, ref: `${ref} ${afterType.replace("*", "")}` },
  };
  return [
    [
      "schema/element",
      `${ELEMENT} name!:NCName substitutionGroup:${heads} abstract:boolean final:derivation`,
      content,
      { conflicts: TYPE_ONCE },
    ],
    ["element", `${ELEMENT} ref:QName form:form ${OCCURS} ${more}`, content, local],
    ["all/element", `${ELEMENT} ref:QName form:form ${occursInAll} ${more}`, content, local],
  ];
};

/** The rows of attributes, with the attributes that only one version has, on each of them or on a local one. */
const attributeRows = (more = "", moreLocal = "", conflicts = {}): Row[] => [
  [
    "schema/attribute",
    `name!:attributeName type:QName ${VALUE} ${more}`,
    "simpleType?",
    { conflicts: { type: "simpleType", default: "fixed" } },
  ],
  [
    "attribute",
    `name:attributeName ref:QName type:QName use:use form:form ${VALUE} ${more} ${moreLocal}`,
    "simpleType?",
    {
      oneOf: "name ref",
      conflicts: {
        ...conflicts,
        type: "simpleType",
        default: "fixed",
        ref: "type form simpleType",
      },
    },
  ],
];

/** What only 1.1 has in a type. */
interface TypeParts {
  /** The particle of complex content, with what can be before it. */
  particle: string;
  /** The same in a restriction. */
  restricted: string;
  /** The children after the attributes. */
  last: string;
  /** The attributes of an xs:complexType. */
  more: string;
}

/** The rows of types, with the facets that there are. */
const typeRows = (facetNames: Set<string>, parts?: TypeParts): Row[] => {
  const { particle = PARTICLE, restricted = PARTICLE, last = "", more = "" } = parts ?? {};
  const facets = `(${[...facetNames].join("|")})*`;
  const attributes = `${ATTRIBUTES} ${last}`.trim();
  const content = `${particle} ${attributes}`;
  const type = `(simpleContent|complexContent|(${content}))`;
  return [
    [
      "schema/complexType redefine/complexType",
      `name!:NCName mixed:boolean abstract:boolean final:derivation block:derivation ${more}`,
      type,
    ],
    ["complexType", `mixed:boolean ${more}`, type],
    ["simpleContent/extension", "base!:QName", attributes],
    ["complexContent/extension", "base!:QName", content],
    ["complexContent/restriction", "base!:QName", `${restricted} ${attributes}`],
    ["simpleContent/restriction", "base!:QName", `simpleType? ${facets} ${attributes}`],
    ["restriction", "base:QName", `simpleType? ${facets}`, { oneOf: "base simpleType" }],
  ];
};

/**
 * One row per element: `parent/name` where the place decides, else `name`. An attribute is `name:type`, with a `!` when it is
 * required; its type is a built-in one or one that `isValid` in structure.ts names. An `id` and an `annotation?` in front
 * of the content are added, except where NO_ID and OWN_ANNOTATION say otherwise.
 */
const ROWS: Row[] = [
  ["schema", SCHEMA, `${INCLUSIONS} ${DECLARATIONS}`],
  ["include", "schemaLocation!:anyURI"],
  ["redefine", "schemaLocation!:anyURI", `(annotation|${DEFINITIONS})*`],
  ["import", "namespace:namespace schemaLocation:anyURI"],
  ["annotation", "", "(appinfo|documentation)*"],
  ["appinfo documentation", "source:anyURI"],
  ["notation", "name!:NCName public:token system:anyURI"],

  ...elementRows({ heads: "QName", occursInAll: "minOccurs:zeroOrOne maxOccurs:zeroOrOne" }),
  ["unique key", "name!:NCName", "selector field+"],
  ["keyref", "name!:NCName refer!:QName", "selector field+"],
  ["selector field", "xpath!:token"],

  ...attributeRows(),
  ["schema/attributeGroup redefine/attributeGroup", "name!:NCName", ATTRIBUTES],
  ["attributeGroup", "ref!:QName"],
  ["anyAttribute", WILDCARD, "", NOT_BOTH],

  ...typeRows(FACET_NAMES["1.0"]),
  ["simpleContent", "", "(restriction|extension)"],
  ["complexContent", "mixed:boolean", "(restriction|extension)"],

  ["schema/group redefine/group", "name!:NCName", MODEL_GROUP],
  ["group", `ref!:QName ${OCCURS}`],
  ["group/all", "", "element*"],
  ["group/choice group/sequence", "", PARTICLES],
  ["all", "minOccurs:zeroOrOne maxOccurs:one", "element*"],
  ["choice sequence", OCCURS, PARTICLES],
  ["any", `${WILDCARD} ${OCCURS}`, "", NOT_BOTH],

  [
    "schema/simpleType redefine/simpleType",
    "name!:NCName final:simpleDerivation",
    "(restriction|list|union)",
  ],
  ["simpleType", "", "(restriction|list|union)"],
  ["list", "itemType:QName", "simpleType?", { oneOf: "itemType simpleType" }],
  ["union", "memberTypes:qnames", "simpleType*"],
  ["minExclusive minInclusive maxExclusive maxInclusive", "value!:string fixed:boolean"],
  ["length minLength maxLength fractionDigits", "value!:nonNegativeInteger fixed:boolean"],
  ["totalDigits", "value!:positiveInteger fixed:boolean"],
  ["whiteSpace", "value!:whiteSpace fixed:boolean"],
  ["enumeration", "value!:string"],
  ["pattern", "value!:pattern"],
];

/** An identity constraint of 1.1 holds nothing when it has a `ref` (Structures 1.1, 3.11.3). */
const REFERABLE = "(selector field+)?";

/** The rows that XSD 1.1 adds, or has instead of those of 1.0. */
const ROWS_OF_11: Row[] = [
  [
    "schema",
    `${SCHEMA} xpathDefaultNamespace:anyURI defaultAttributes:QName`,
    `${INCLUSIONS.replace("redefine", "redefine|override")} (defaultOpenContent annotation*)? ${DECLARATIONS}`,
  ],
  ["override", "schemaLocation!:anyURI", `(annotation|${DEFINITIONS}|element|attribute|notation)*`],
  // `checkCombinations` has the rule on `mode` and the xs:any
  ["openContent", "mode:openContentMode", "any?"],
  ["defaultOpenContent", "mode:defaultOpenContentMode appliesToEmpty:boolean", "any"],
  ["openContent/any defaultOpenContent/any", WILDCARD, "", NOT_BOTH],
  ...typeRows(FACET_NAMES["1.1"], {
    particle: `openContent? ${PARTICLE}`,
    // The schema for schemas asks for a particle next to the xs:openContent (W3C bug 16786)
    restricted: "(openContent? (group|all|choice|sequence))?",
    last: "assert*",
    more: "defaultAttributesApply:boolean",
  }),
  ...elementRows({
    heads: "qnames",
    occursInAll: OCCURS,
    afterType: "alternative*",
    more: TARGET,
    conflicts: TARGET_CONFLICTS,
  }),
  [
    "alternative",
    "test:string type:QName xpathDefaultNamespace:anyURI",
    "(simpleType|complexType)?",
    { oneOf: "type simpleType complexType" },
  ],
  ["unique key", "name:NCName ref:QName", REFERABLE, { oneOf: "name ref, ref selector" }],
  [
    "keyref",
    "name:NCName ref:QName refer:QName",
    REFERABLE,
    { oneOf: "name ref, ref selector, ref refer" },
  ],
  ["selector field", "xpath!:token xpathDefaultNamespace:anyURI"],
  ...attributeRows("inheritable:boolean", TARGET, TARGET_CONFLICTS),
  ["group/all", "", "(element|any|group)*"],
  ["all", "minOccurs:zeroOrOne maxOccurs:zeroOrOne", "(element|any|group)*"],
  ["all/group", "ref!:QName minOccurs:one maxOccurs:one"],
  ["assert assertion", "test!:string xpathDefaultNamespace:anyURI"],
  [
    "schema/simpleType redefine/simpleType",
    "name!:NCName final:anyDerivation",
    "(restriction|list|union)",
  ],
  ["explicitTimezone", "value!:explicitTimezone fixed:boolean"],
];

const NO_ID = ["appinfo", "documentation"];
const OWN_ANNOTATION = [...NO_ID, "schema", "redefine", "override", "annotation"];

const words = (text = ""): string[] => text.match(/\S+/g) ?? [];

const shapeOf = (name: string, [, attributes, ownContent = "", rules]: Row): Shape => {
  const content = OWN_ANNOTATION.includes(name) ? ownContent : `annotation? ${ownContent}`.trim();
  const own = words(NO_ID.includes(name) ? attributes : `id:ID ${attributes}`).map((attribute) => {
    const [key, type] = attribute.split(":");
    return [key.replace("!", ""), { type, required: key.endsWith("!") }] as const;
  });
  return {
    attributes: new Map(own),
    content,
    order: new RegExp(`^${content.replace(/\w+/g, "(?:$&,)").replace(/ /g, "")}$`),
    oneOf: (rules?.oneOf?.split(",") ?? []).map(words),
    conflicts: Object.entries(rules?.conflicts ?? {}).map(([key, others]) => [key, words(others)]),
  };
};

const shapesOf = (rows: Row[]) =>
  rows.flatMap((row) => words(row[0]).map((name) => [name, shapeOf(name, row)] as const));

const SHAPES_OF_10 = new Map(shapesOf(ROWS));
const SHAPES: Record<XsdVersion, Map<string, Shape>> = {
  "1.0": SHAPES_OF_10,
  "1.1": new Map([...SHAPES_OF_10, ...shapesOf(ROWS_OF_11)]),
};

/** The elements that only XSD 1.1 has. */
const ELEMENTS_OF_11 = new Set(
  words("alternative assert assertion defaultOpenContent explicitTimezone openContent override"),
);

/** The attributes that only XSD 1.1 has, each with the `parent/name` of the elements that may have it. */
const ATTRIBUTES_OF_11 = new Map<string, RegExp>([
  ["defaultAttributes", /\/schema$/],
  ["defaultAttributesApply", /\/complexType$/],
  ["inheritable", /\/attribute$/],
  ["ref", /\/(unique|key|keyref)$/],
  ["targetNamespace", /^(?!schema\/).*\/(element|attribute)$/],
  ["xpathDefaultNamespace", /\/(schema|selector|field)$/],
]);

export const isElementOf11 = (name: string): boolean => ELEMENTS_OF_11.has(name);

export const isAttributeOf11 = (attribute: string, name: string, parent = ""): boolean =>
  ATTRIBUTES_OF_11.get(attribute)?.test(`${parent}/${name}`) ?? false;

export const shapeFor = (version: XsdVersion, name: string, parent = ""): Shape | undefined => {
  const shapes = SHAPES[version];
  // What an xs:override holds takes the place of a child of an xs:schema
  return shapes.get(`${parent === "override" ? "schema" : parent}/${name}`) ?? shapes.get(name);
};
