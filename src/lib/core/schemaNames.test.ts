import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}<xs:element name="r"/></xs:schema>`;

const validate = (body: string, attributes?: string, xml = "<r/>") =>
  new Checkr().validate(xml, schema(body, attributes));

/** The name in each SCHEMA_INVALID error; any other code stays visible. */
const mistakes = (body: string, attributes?: string, xml?: string): unknown[] =>
  validate(body, attributes, xml).errors.map(({ code, actual }) =>
    code === "SCHEMA_INVALID" ? actual : code,
  );

const complexType = (content: string): string =>
  `<xs:complexType name="t">${content}</xs:complexType>`;
const constraint = (kind: string, attributes: string, fields = ["@a"], selector = "i"): string =>
  `<xs:${kind} ${attributes}><xs:selector xpath="${selector}"/>${fields
    .map((xpath) => `<xs:field xpath="${xpath}"/>`)
    .join("")}</xs:${kind}>`;
const element = (content: string): string => `<xs:element name="e">${content}</xs:element>`;
const withSelector = (xpath: string): string =>
  element(constraint("unique", 'name="u"', ["@a"], xpath));
const withField = (xpath: string): string => element(constraint("key", 'name="k"', [xpath]));

const TARGET = 'targetNamespace="urn:t" xmlns:t="urn:t"';

describe("references of a schema", () => {
  it("names the missing type in the message", () => {
    const result = validate('<xs:element name="e" type="xs:integr"/>');
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        code: "SCHEMA_INVALID",
        message: expect.stringContaining("xs:integr"),
        actual: "xs:integr",
      },
    ]);
  });

  it.each([
    ["type of an element", '<xs:element name="e" type="none"/>'],
    ["type of an attribute", '<xs:attribute name="a" type="none"/>'],
    ["head", '<xs:element name="e" substitutionGroup="none"/>'],
    ["element", complexType('<xs:sequence><xs:element ref="none"/></xs:sequence>')],
    ["attribute", complexType('<xs:attribute ref="none"/>')],
    ["group", complexType('<xs:group ref="none"/>')],
    ["attribute group", complexType('<xs:attributeGroup ref="none"/>')],
    [
      "extension base",
      complexType('<xs:complexContent><xs:extension base="none"/></xs:complexContent>'),
    ],
    ["restriction base", '<xs:simpleType name="s"><xs:restriction base="none"/></xs:simpleType>'],
    ["item type", '<xs:simpleType name="s"><xs:list itemType="none"/></xs:simpleType>'],
    [
      "member type",
      '<xs:simpleType name="s"><xs:union memberTypes="xs:int none xs:string"/></xs:simpleType>',
    ],
    [
      "key",
      `<xs:element name="e">${constraint("keyref", 'name="none" refer="none"')}</xs:element>`,
    ],
  ])("reports a missing %s", (_, body) => {
    expect(mistakes(body)).toEqual(["none"]);
  });

  it("reports every mistake, and does not validate the document", () => {
    const body = '<xs:element name="e" type="one"/><xs:element name="e" type="two"/>';
    expect(mistakes(body, "", "<unknown/>")).toEqual(["e", "one", "two"]);
  });

  it("does not take a declaration of another kind", () => {
    expect(mistakes('<xs:element name="e" type="r"/>')).toEqual(["r"]);
  });

  it("looks a name up in the namespace of its prefix", () => {
    const body = (type: string) => `${complexType("")}<xs:element name="e" type="${type}"/>`;
    expect(mistakes(body("t:t"), TARGET, '<t:r xmlns:t="urn:t"/>')).toEqual([]);
    expect(mistakes(body("t:none"), TARGET)).toEqual(["t:none"]);
    expect(mistakes(body("t"), TARGET)).toEqual(["t"]);
    expect(mistakes(body("unbound:t"), TARGET)).toEqual(["unbound:t"]);
    expect(mistakes(body("t"), `${TARGET} xmlns="urn:t"`, '<r xmlns="urn:t"/>')).toEqual([]);
  });

  it("accepts a name that another document may declare", () => {
    const element = (type: string) => `<xs:element name="e" type="${type}"/>`;
    expect(mistakes(element("o:t"), 'xmlns:o="urn:other"')).toEqual([]);
    expect(mistakes(complexType('<xs:attribute ref="xml:lang"/>'))).toEqual([]);
    expect(mistakes(`<xs:include schemaLocation="a.xsd"/>${element("t")}`)).toEqual([]);
    expect(mistakes(`<xs:import/>${element("t")}`, TARGET, '<t:r xmlns:t="urn:t"/>')).toEqual([]);
  });

  it("ignores the content of an annotation", () => {
    const example = '<xs:element name="r" type="none"/>';
    expect(
      mistakes(`<xs:annotation><xs:documentation>${example}</xs:documentation></xs:annotation>`),
    ).toEqual([]);
  });
});

describe("names that a schema declares twice", () => {
  const simpleType = '<xs:simpleType name="t"><xs:restriction base="xs:int"/></xs:simpleType>';
  const unique = constraint("unique", 'name="t"');

  it.each([
    ["elements", '<xs:element name="t"/><xs:element name="t"/>'],
    ["attributes", '<xs:attribute name="t"/><xs:attribute name="t"/>'],
    ["a simple and a complex type", simpleType + complexType("")],
    ["groups", '<xs:group name="t"><xs:sequence/></xs:group>'.repeat(2)],
    ["attribute groups", '<xs:attributeGroup name="t"/>'.repeat(2)],
    ["notations", '<xs:notation name="t" public="p"/>'.repeat(2)],
    [
      "identity constraints on two elements",
      `<xs:element name="a">${unique}</xs:element><xs:element name="b">${constraint("key", 'name="t"')}</xs:element>`,
    ],
  ])("reports %s", (_, body) => {
    expect(mistakes(body)).toEqual(["t"]);
  });

  it("accepts one name for declarations of different kinds, and for local elements", () => {
    const local = '<xs:sequence><xs:element name="t"/><xs:element name="t"/></xs:sequence>';
    expect(mistakes(`${complexType(local)}<xs:element name="t">${unique}</xs:element>`)).toEqual(
      [],
    );
  });
});

describe("the xpath of a selector or field", () => {
  const OUTSIDE = [
    "",
    "a[1]",
    "/a",
    "//a",
    "a//b",
    "a/",
    ".//",
    "a|",
    "..",
    "a b",
    "1a",
    "p:a",
    "parent::a",
    "text()",
    "@a/b",
  ];

  it.each(OUTSIDE)("reports %j in a selector", (xpath) => {
    expect(mistakes(withSelector(xpath))).toEqual([xpath]);
  });

  it.each(OUTSIDE)("reports %j in a field", (xpath) => {
    expect(mistakes(withField(xpath))).toEqual([xpath]);
  });

  it.each(["@a", "i/@a", "attribute::a"])("reports %j in a selector only", (xpath) => {
    expect(mistakes(withSelector(xpath))).toEqual([xpath]);
    expect(mistakes(withField(xpath))).toEqual([]);
  });

  it.each([".", "*", "a", " a / b ", "./a", ".//a", ". // a", ".//.", "a | .//b", "child::a"])(
    "accepts %j",
    (xpath) => {
      expect(mistakes(withSelector(xpath))).toEqual([]);
      expect(mistakes(withField(xpath))).toEqual([]);
    },
  );

  it("accepts a prefix that is declared", () => {
    const paths = withField("p:a/p:*/@xml:lang");
    expect(mistakes(paths, 'xmlns:p="urn:p"')).toEqual([]);
  });
});

describe("the fields of a keyref", () => {
  const pair = (kind: string, keyFields: string[], refFields: string[]): string =>
    element(
      constraint("keyref", 'name="ref" refer="k"', refFields) +
        constraint(kind, 'name="k"', keyFields),
    );

  it.each(["key", "unique"])("reports another number of them than its %s has", (kind) => {
    expect(mistakes(pair(kind, ["@a"], ["@a", "@b"]))).toEqual(["ref"]);
    expect(mistakes(pair(kind, ["@a", "@b"], ["@a"]))).toEqual(["ref"]);
    expect(mistakes(pair(kind, ["@a", "@b"], ["@c", "@d"]))).toEqual([]);
  });

  it("does not compare with a key that is not loaded", () => {
    const body = element(constraint("keyref", 'name="k" refer="o:k"', ["@a", "@b"]));
    expect(mistakes(body, 'xmlns:o="urn:o"')).toEqual([]);
  });
});

describe("notations", () => {
  const PNG = '<xs:notation name="png" public="image/png"/>';
  const restriction = (facets: string, name = ""): string =>
    `<xs:simpleType ${name}><xs:restriction base="xs:NOTATION">${facets}</xs:restriction></xs:simpleType>`;
  const enumerated = restriction('<xs:enumeration value="png"/>', 'name="s"');
  const open = restriction("", 'name="s"');

  it.each([
    ["an element", '<xs:element name="e" type="xs:NOTATION"/>'],
    ["an attribute", '<xs:attribute name="a" type="xs:NOTATION"/>'],
    ["an item type", '<xs:simpleType name="l"><xs:list itemType="xs:NOTATION"/></xs:simpleType>'],
    [
      "simple content",
      '<xs:complexType name="c"><xs:simpleContent><xs:extension base="xs:NOTATION"/></xs:simpleContent></xs:complexType><xs:element name="e" type="c"/>',
    ],
    ["a type in place", element(restriction(""))],
    ["a named type", `${open}<xs:element name="e" type="s"/>`],
  ])("reports xs:NOTATION without an enumeration in %s", (_, body) => {
    expect(mistakes(PNG + body)).toEqual(["xs:NOTATION"]);
  });

  it("accepts xs:NOTATION with an enumeration, and as a member type", () => {
    expect(mistakes(`${PNG}${enumerated}<xs:attribute name="a" type="s"/>`)).toEqual([]);
    const union = '<xs:simpleType name="u"><xs:union memberTypes="xs:NOTATION"/></xs:simpleType>';
    expect(mistakes(union)).toEqual([]);
  });

  it("reports an enumeration of a notation that the schema does not declare", () => {
    expect(mistakes(enumerated)).toEqual(["png"]);
    expect(mistakes(PNG + enumerated, 'targetNamespace="urn:t"')).toEqual(["png"]);
    expect(mistakes(restriction('<xs:enumeration value="o:png"/>', 'name="s"'))).toEqual(["o:png"]);
  });

  it("accepts an enumeration of a notation that another document may declare", () => {
    const other = restriction('<xs:enumeration value="o:png"/>', 'name="s"');
    expect(mistakes(other, 'xmlns:o="urn:o"')).toEqual([]);
    expect(mistakes(`<xs:include schemaLocation="a.xsd"/>${enumerated}`)).toEqual([]);
  });

  it("reports a notation without public and system", () => {
    expect(mistakes('<xs:notation name="n"/>')).toEqual(["notation"]);
    expect(mistakes('<xs:notation name="n" system="viewer.exe"/>')).toEqual([]);
  });
});
