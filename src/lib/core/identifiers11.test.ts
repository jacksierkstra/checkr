import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

const INVALID = "SCHEMA_INVALID";
const DUPLICATE = "DUPLICATE_ID";
const UNRESOLVED = "UNRESOLVED_IDREF";

const codesOf = (xml: string, xsd: string, xsdVersion: XsdVersion = "1.1") =>
  new Checkr({ xsdVersion }).validate(xml, xsd).errors.map(({ code }) => code);

/** A schema for <r> with any number of <p>, which have the given children and attributes. */
const schema = (attributes: string, children = "", globals = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${globals}
    <xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="p" maxOccurs="unbounded"><xs:complexType>
        <xs:choice minOccurs="0" maxOccurs="unbounded">${children}</xs:choice>${attributes}
      </xs:complexType></xs:element>
    </xs:sequence></xs:complexType></xs:element>
  </xs:schema>`;

const ID = '<xs:attribute name="id" type="xs:ID"/>';
const REF = '<xs:attribute name="ref" type="xs:IDREF"/>';

describe("several xs:ID attributes on one element", () => {
  const DECLARED = `${ID}<xs:attribute name="id2" type="xs:ID"/>`;
  const BY_WILDCARD = `${ID}<xs:anyAttribute/>`;
  const GLOBAL = '<xs:attribute name="id2" type="xs:ID"/>';

  it.each([
    ['<p id="a" id2="b"/><p id="c" id2="c"/>', []],
    ['<p id="a" id2="b"/><p id="b"/>', [DUPLICATE]],
    ['<p id="a" id2="b"/><p id2=" a "/>', [DUPLICATE]],
  ])("counts the elements that have an ID: %s gives %j", (content, expected) => {
    expect(codesOf(`<r>${content}</r>`, schema(DECLARED))).toEqual(expected);
    expect(codesOf(`<r>${content}</r>`, schema(BY_WILDCARD, "", GLOBAL))).toEqual(expected);
  });

  it("is a mistake in 1.0 mode", () => {
    const xml = '<r><p id="a" id2="b"/></r>';
    expect(codesOf(xml, schema(DECLARED), "1.0")).toEqual([INVALID]);
    expect(codesOf(xml, schema(BY_WILDCARD, "", GLOBAL), "1.0")).toEqual(["ATTRIBUTE_INVALID"]);
  });
});

describe("the value of an element as xs:ID", () => {
  const XSD = schema(ID + REF, '<xs:element name="id" type="xs:ID" nillable="true"/>');

  it.each([
    ['<p id="a"><id>a</id><id> a </id></p><p ref="a"/>', [], [DUPLICATE]],
    ["<p><id>a</id></p><p><id>a</id></p>", [DUPLICATE], [DUPLICATE]],
    ['<p id="a"/><p><id>a</id></p>', [DUPLICATE], [DUPLICATE]],
  ])("belongs to the parent: %s gives %j", (content, expected, expected10) => {
    expect(codesOf(`<r>${content}</r>`, XSD)).toEqual(expected);
    expect(codesOf(`<r>${content}</r>`, XSD, "1.0")).toEqual(expected10);
  });

  it("belongs to nothing when it is the root", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="r" type="xs:ID"/></xs:schema>`;
    expect(codesOf("<r>a</r>", xsd)).toEqual([UNRESOLVED]);
    expect(codesOf("<r>a</r>", xsd, "1.0")).toEqual([]);
  });
});

describe("a default or fixed value on an xs:ID", () => {
  const attribute = (constraint: string) =>
    schema(`<xs:attribute name="id" type="code" ${constraint}="a"/>${REF}`, "", CODE);
  const CODE =
    '<xs:simpleType name="code"><xs:restriction base="xs:ID"><xs:maxLength value="1"/></xs:restriction></xs:simpleType>';

  it.each(["default", "fixed"])("counts for an element without the attribute: %s", (constraint) => {
    const xsd = attribute(constraint);
    expect(codesOf('<r><p ref="a"/></r>', xsd)).toEqual([]);
    expect(codesOf("<r><p/><p/></r>", xsd)).toEqual([DUPLICATE]);
    expect(codesOf('<r><p/><p id="a"/></r>', xsd)).toEqual([DUPLICATE]);
    expect(codesOf("<r><p/></r>", xsd, "1.0")).toEqual([INVALID]);
  });

  it("counts for an empty element", () => {
    const xsd = schema("", '<xs:element name="id" type="xs:ID" default="a"/>');
    expect(codesOf("<r><p><id/><id/></p><p><id>b</id></p></r>", xsd)).toEqual([]);
    expect(codesOf("<r><p><id/></p><p><id/></p></r>", xsd)).toEqual([DUPLICATE]);
    expect(codesOf("<r><p><id/></p></r>", xsd, "1.0")).toEqual([INVALID]);
  });

  it("must still fit its type", () => {
    const xsd = schema('<xs:attribute name="id" type="xs:ID" default="1a"/>');
    expect(codesOf("<r><p/></r>", xsd)).toEqual([INVALID]);
  });

  it("is a reference for an xs:IDREF", () => {
    const xsd = schema(`${ID}<xs:attribute name="ref" type="xs:IDREF" default="a"/>`);
    expect(codesOf('<r><p id="a"/></r>', xsd)).toEqual([]);
    expect(codesOf('<r><p id="b"/></r>', xsd)).toEqual([UNRESOLVED]);
  });
});

describe("identifiers in lists and unions", () => {
  const TYPES = `
    <xs:simpleType name="idOrInt"><xs:union memberTypes="xs:int xs:ID"/></xs:simpleType>
    <xs:simpleType name="refOrInt"><xs:union memberTypes="xs:int xs:IDREF"/></xs:simpleType>
    <xs:simpleType name="ids"><xs:list itemType="idOrInt"/></xs:simpleType>
    <xs:simpleType name="refs"><xs:list itemType="refOrInt"/></xs:simpleType>`;
  const XSD = schema(
    '<xs:attribute name="ids" type="ids" default="z"/><xs:attribute name="refs" type="refs"/>',
    '<xs:element name="ids" type="ids"/>',
    TYPES,
  );

  it.each([
    ['<p ids="a 1 a"><ids>a b</ids></p><p ids="1" refs="a 2 b"/>', []],
    ['<p ids="a 1"/><p ids="b a"/>', [DUPLICATE]],
    ['<p ids="a" refs="3 b"/>', [UNRESOLVED]],
    ['<p/><p ids="a" refs="z"/>', []],
  ])("finds each of them: %s gives %j", (content, expected) => {
    expect(codesOf(`<r>${content}</r>`, XSD)).toEqual(expected);
  });
});

describe("a list of one item in an identity constraint", () => {
  const XSD = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
    <xs:simpleType name="names"><xs:list itemType="xs:Name"/></xs:simpleType>
    <xs:element name="r">
      <xs:complexType><xs:sequence>
        <xs:element name="p" maxOccurs="unbounded"><xs:complexType>
          <xs:attribute name="key" type="xs:Name"/><xs:attribute name="ref" type="names"/>
        </xs:complexType></xs:element>
      </xs:sequence></xs:complexType>
      <xs:key name="k"><xs:selector xpath="p"/><xs:field xpath="@key"/></xs:key>
      <xs:keyref name="kr" refer="k"><xs:selector xpath="p"/><xs:field xpath="@ref"/></xs:keyref>
    </xs:element>
  </xs:schema>`;

  it("is the same value as the item, but not in 1.0 mode", () => {
    const xml = '<r><p key="a" ref="a"/></r>';
    expect(codesOf(xml, XSD)).toEqual([]);
    expect(codesOf(xml, XSD, "1.0")).toEqual(["REFERENCE_VIOLATION"]);
    expect(codesOf('<r><p key="a" ref="a a"/></r>', XSD)).toEqual(["REFERENCE_VIOLATION"]);
  });
});
