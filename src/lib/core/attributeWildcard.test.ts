import { Checkr } from "@lib/core/main";

const A = '<xs:attribute name="a" type="xs:string"/>';
const any = (namespace = "##any") =>
  `<xs:anyAttribute namespace="${namespace}" processContents="lax"/>`;
const group = (name: string) => `<xs:attributeGroup ref="t:${name}"/>`;
const define = (name: string, content: string) =>
  `<xs:attributeGroup name="${name}">${content}</xs:attributeGroup>`;
const derived = (content: "simple" | "complex", kind: string, base: string, attributes: string) =>
  `<xs:${content}Content><xs:${kind} base="${base}">${attributes}</xs:${kind}></xs:${content}Content>`;
const extension = (base: string, attributes: string) =>
  derived("complex", "extension", base, attributes);
const restriction = (base: string, attributes: string) =>
  derived("complex", "restriction", base, attributes);

const GLOBALS = [
  define("Open", A + any()),
  define("Nested", group("Open")),
  define("NestedB", group("B")),
  define("A", any("urn:a")),
  define("B", any("urn:b")),
  define("AB", any("urn:a urn:b")),
  define("BC", any("urn:b urn:c")),
  define("Other", any("##other")),
  define("Skip", '<xs:anyAttribute processContents="skip"/>'),
  define("Strict", '<xs:anyAttribute processContents="strict"/>'),
  `<xs:complexType name="Plain">${A}</xs:complexType>`,
  `<xs:complexType name="OnlyA">${group("A")}</xs:complexType>`,
  `<xs:complexType name="OnlyAB">${group("AB")}</xs:complexType>`,
  `<xs:complexType name="Nothing">${group("A")}${group("B")}</xs:complexType>`,
  `<xs:complexType name="Text">${derived("simple", "extension", "xs:string", group("A"))}</xs:complexType>`,
].join("");

const codes = (attributes: string, type: string) =>
  new Checkr()
    .validate(
      `<t:r xmlns:t="urn:t" xmlns:a="urn:a" xmlns:b="urn:b" xmlns:c="urn:c" ${attributes}/>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" targetNamespace="urn:t">
        ${GLOBALS}${type}</xs:schema>`,
    )
    .errors.map((error) => error.code);

const VALID: string[] = [];
const INVALID = ["ATTRIBUTE_INVALID"];

describe.each([
  [
    "in place",
    (type: string) => `<xs:element name="r"><xs:complexType>${type}</xs:complexType></xs:element>`,
  ],
  [
    "in a named type",
    (type: string) =>
      `<xs:complexType name="T">${type}</xs:complexType><xs:element name="r" type="t:T"/>`,
  ],
])("the attribute wildcard of a type %s", (_form, declare) => {
  it.each([
    ["comes from a group", group("Open"), 'a="1" z="1"', VALID],
    ["comes from a nested group", group("Nested"), 'a="1" z="1"', VALID],
    ["takes a list", any("urn:a urn:b"), 'a:x="1" b:x="1"', VALID],
    ["rejects what is not in the list", any("urn:a urn:b"), 'c:x="1"', INVALID],
    ["takes ##local in a list", any("##local urn:a"), 'z="1" a:x="1"', VALID],
    ["takes ##targetNamespace in a list", any("##targetNamespace urn:a"), 't:x="1"', VALID],
    ["rejects no namespace for ##targetNamespace", any("##targetNamespace"), 'z="1"', INVALID],
    ["allows nothing for an empty list", any(""), 'z="1"', INVALID],
  ])("%s", (_case, type, attributes, expected) => {
    expect(codes(attributes, declare(type))).toEqual(expected);
  });

  it.each([
    ["is empty for two groups", group("A") + group("B"), 'a:x="1"', INVALID],
    ["is empty for two groups with an attribute", A + group("A") + group("B"), 'a:x="1"', INVALID],
    ["is empty with the own wildcard", group("NestedB") + any("urn:a"), 'b:x="1"', INVALID],
    ["allows what two lists share", group("AB") + group("BC"), 'b:x="1"', VALID],
    ["rejects what one list lacks", group("AB") + group("BC"), 'a:x="1"', INVALID],
    ["narrows ##any", group("Open") + group("A"), 'b:x="1"', INVALID],
    ["keeps a list next to ##other", group("Other") + any("urn:a ##local"), 'a:x="1"', VALID],
    ["drops ##local next to ##other", group("Other") + any("urn:a ##local"), 'z="1"', INVALID],
    ["takes processContents of its own first", group("Strict") + any(), 'z="1"', VALID],
    ["takes that of the first group", group("Skip") + group("Strict"), 'z="1"', VALID],
  ])("intersection %s", (_case, type, attributes, expected) => {
    expect(codes(attributes, declare(type))).toEqual(expected);
  });

  it.each([
    ["an extension adds the one of a group", extension("t:Plain", group("A")), 'a:x="1"', VALID],
    ["an extension keeps that of its base", extension("t:OnlyA", group("B")), 'a:x="1"', VALID],
    ["an extension adds to that of its base", extension("t:OnlyA", group("B")), 'b:x="1"', VALID],
    ["an extension adds nothing else", extension("t:OnlyA", group("B")), 'c:x="1"', INVALID],
    ["an extension inherits an empty one", extension("t:Nothing", ""), 'a:x="1"', INVALID],
    ["an extension replaces an empty one", extension("t:Nothing", any()), 'a:x="1"', VALID],
    [
      "an extension of simple content keeps the namespace",
      derived("simple", "extension", "t:Text", A),
      'b:x="1"',
      INVALID,
    ],
    ["a restriction has that of a group", restriction("t:OnlyAB", group("A")), 'a:x="1"', VALID],
    [
      "a restriction narrows that of its base",
      restriction("t:OnlyAB", group("A")),
      'b:x="1"',
      INVALID,
    ],
    ["a restriction drops that of its base", restriction("t:OnlyA", ""), 'a:x="1"', INVALID],
  ])("%s", (_case, type, attributes, expected) => {
    expect(codes(attributes, declare(type))).toEqual(expected);
  });

  it("does not accept an attribute with the name of the group", () => {
    expect(codes('A="1"', declare(group("A")))).toEqual(INVALID);
  });
});

it("reads ##targetNamespace as no namespace in a schema without one", () => {
  const schema = (type: string) =>
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="r"><xs:complexType>${type}</xs:complexType></xs:element></xs:schema>`;
  const validate = (xml: string) =>
    new Checkr().validate(xml, schema(any("##targetNamespace"))).errors.map((error) => error.code);
  expect(validate('<r z="1"/>')).toEqual(VALID);
  expect(validate('<r xmlns:a="urn:a" a:x="1"/>')).toEqual(INVALID);
});

describe("an xs:anyAttribute with the exclusions of XSD 1.1", () => {
  const validate = (wildcard: string, attributes: string, base = "") =>
    new Checkr()
      .validate(
        `<t:r xmlns:t="urn:t" xmlns:a="urn:a" ${attributes}/>`,
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" xmlns:a="urn:a" targetNamespace="urn:t">
          <xs:attribute name="g"/><xs:complexType name="B">${base}</xs:complexType>
          <xs:element name="r"><xs:complexType><xs:complexContent><xs:extension base="t:B">
            <xs:anyAttribute processContents="lax" ${wildcard}/>
          </xs:extension></xs:complexContent></xs:complexType></xs:element>
        </xs:schema>`,
      )
      .errors.map((error) => error.code);

  it.each([
    ['notNamespace="##local"', 'z="1"', INVALID],
    ['notNamespace="##local"', 'a:z="1"', VALID],
    ['notNamespace="##targetNamespace urn:a"', 'a:z="1" t:z="1"', [...INVALID, ...INVALID]],
    ['notQName="a:z"', 'a:z="1"', INVALID],
    ['notQName="a:z"', 'z="1" a:y="1"', VALID],
    ['notQName="xml:lang"', 'xml:lang="en"', INVALID],
    ['notQName="##defined"', 't:g="1"', INVALID],
    ['notQName="##defined"', 't:z="1"', VALID],
  ])("with %s: %s gives %j", (wildcard, attributes, expected) => {
    expect(validate(wildcard, attributes)).toEqual(expected);
  });

  it("still allows what the wildcard of the base allows", () => {
    const base = '<xs:anyAttribute namespace="urn:a" processContents="lax"/>';
    expect(validate('notNamespace="urn:a ##local"', 'a:z="1"', base)).toEqual(VALID);
    expect(validate('notNamespace="urn:a ##local"', 'z="1"', base)).toEqual(INVALID);
  });

  it("cannot extend ##other with ##local alone", () => {
    const base = '<xs:anyAttribute namespace="##other"/>';
    expect(validate('namespace="##local"', "", base)).toEqual(["SCHEMA_INVALID"]);
    expect(validate('namespace="##local ##targetNamespace"', "", base)).toEqual([]);
    expect(validate('namespace="urn:a"', "", base)).toEqual([]);
  });
});
