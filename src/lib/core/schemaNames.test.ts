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
const constraint = (kind: string, attributes: string): string =>
  `<xs:${kind} ${attributes}><xs:selector xpath="i"/><xs:field xpath="@a"/></xs:${kind}>`;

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
