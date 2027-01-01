import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

type Version = "1.0" | "1.1";

const codesOf = (xml: string, xsd: string, xsdVersion: Version = "1.1"): string[] =>
  new Checkr({ xsdVersion }).validate(xml, xsd).errors.map(({ code }) => code);

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;

const TARGET = 'targetNamespace="urn:t" xmlns:t="urn:t"';
const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
const INVALID = ["SCHEMA_INVALID"];

const group = (name: string, content: string): string =>
  `<xs:attributeGroup name="${name}">${content}</xs:attributeGroup>`;
const groupRef = (name: string): string => `<xs:attributeGroup ref="${name}"/>`;
/** An element `r` with this type. */
const root = (content: string, attributes = ""): string =>
  `<xs:element name="r"><xs:complexType ${attributes}>${content}</xs:complexType></xs:element>`;

describe("the default attributes of a schema", () => {
  const DEFAULTS = group("d", '<xs:attribute name="a" type="xs:int" use="required"/>');
  const withDefaults = (content: string, attributes?: string) =>
    schema(DEFAULTS + root(content, attributes), 'defaultAttributes="d"');

  it.each([
    ["<r a='1'/>", []],
    ["<r a='x'/>", ["ATTRIBUTE_INVALID"]],
    ["<r/>", ["ATTRIBUTE_MISSING"]],
  ])("are those of each complex type: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, withDefaults(""))).toEqual(expected);
    expect(codesOf(xml, withDefaults("", 'defaultAttributesApply=" true "'))).toEqual(expected);
  });

  it("are left out with defaultAttributesApply", () => {
    const xsd = withDefaults("", 'defaultAttributesApply="0"');
    expect(codesOf("<r/>", xsd)).toEqual([]);
    expect(codesOf("<r a='1'/>", xsd)).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it("may be there by a reference as well, but not as another attribute", () => {
    expect(codesOf("<r a='1'/>", withDefaults(groupRef("d")))).toEqual([]);
    expect(codesOf("<r a='1'/>", withDefaults('<xs:attribute name="a"/>'))).toEqual(INVALID);
  });

  it.each([
    ["a group that does not exist", "", "none", INVALID],
    ["a namespace without an xs:import", "", "o:d", INVALID],
    ["an imported namespace", '<xs:import namespace="urn:o"/>', "o:d", []],
  ])("can refer to %s: %s", (_, body, name, expected) => {
    const xsd = schema(body + root(""), `defaultAttributes="${name}" xmlns:o="urn:o"`);
    expect(codesOf("<r/>", xsd)).toEqual(expected);
  });

  it("are a mistake in 1.0", () => {
    expect(codesOf("<r a='1'/>", withDefaults(""), "1.0")).toEqual(INVALID);
    expect(codesOf("<r/>", schema(root("", 'defaultAttributesApply="0"')), "1.0")).toEqual(INVALID);
  });
});

describe("an attribute group that contains itself", () => {
  const circle = schema(
    group("g", `<xs:attribute name="a"/>${groupRef("h")}`) +
      group("h", `<xs:attribute name="b" type="xs:int"/>${groupRef("g")}`) +
      root(groupRef("h")),
  );

  it("has the attributes of the whole circle", () => {
    expect(codesOf("<r a='x' b='1'/>", circle)).toEqual([]);
    expect(codesOf("<r b='x'/>", circle)).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codesOf("<r c='1'/>", circle)).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it("is a mistake in 1.0", () => {
    expect(codesOf("<r/>", circle, "1.0")).toContain("SCHEMA_INVALID");
  });
});

describe("the targetNamespace of a local declaration", () => {
  const local = (attributes: string) =>
    schema(
      root(
        `<xs:sequence><xs:element name="e" ${attributes}/></xs:sequence>
         <xs:attribute name="a" ${attributes}/>`,
      ),
      TARGET,
    );

  it("is the namespace of the element and attribute", () => {
    const xsd = local('targetNamespace="urn:t"');
    expect(codesOf('<t:r xmlns:t="urn:t" t:a="1"><t:e/></t:r>', xsd)).toEqual([]);
    expect(codesOf('<t:r xmlns:t="urn:t"><e/></t:r>', xsd)).not.toEqual([]);
    expect(codesOf('<t:r xmlns:t="urn:t"><t:e/></t:r>', xsd, "1.0")).toContain("SCHEMA_INVALID");
  });

  it.each(['targetNamespace="urn:t" form="qualified"', 'targetNamespace="urn:o"'])(
    "is a mistake with %s",
    (attributes) => {
      expect(codesOf("<r/>", local(attributes))).toContain("SCHEMA_INVALID");
    },
  );

  it("may differ from that of the schema in a restriction", () => {
    const xsd = schema(
      `<xs:complexType name="base"><xs:sequence>
         <xs:any namespace="urn:o" processContents="lax"/>
       </xs:sequence></xs:complexType>
       ${root(`<xs:complexContent><xs:restriction base="t:base"><xs:sequence>
         <xs:element name="e" type="xs:int" targetNamespace="urn:o"/>
       </xs:sequence></xs:restriction></xs:complexContent>`)}`,
      TARGET,
    );
    const document = (value: string) => `<t:r xmlns:t="urn:t"><e xmlns="urn:o">${value}</e></t:r>`;
    expect(codesOf(document("1"), xsd)).toEqual([]);
    expect(codesOf(document("x"), xsd)).toEqual(["TYPE_MISMATCH"]);
  });
});

describe("an element with several substitution heads", () => {
  const heads = (type: string, more = "") =>
    schema(
      `<xs:element name="h" type="xs:decimal"/><xs:element name="i" type="xs:integer"/>
       <xs:element name="m" type="${type}" substitutionGroup="h i"/>${more}
       ${root('<xs:sequence><xs:element ref="h"/><xs:element ref="i"/></xs:sequence>')}`,
    );

  it("can take the place of each", () => {
    expect(codesOf("<r><m>1</m><m>2</m></r>", heads("xs:int"))).toEqual([]);
    expect(codesOf("<r><m>1</m><m>2</m></r>", heads("xs:int"), "1.0")).toContain("SCHEMA_INVALID");
  });

  it("must have a type that fits each", () => {
    expect(codesOf("<r/>", heads("xs:decimal"))).toEqual(INVALID);
  });

  it("may not be in a circle", () => {
    const circle =
      '<xs:element name="p" substitutionGroup="h q"/><xs:element name="q" substitutionGroup="p"/>';
    expect(codesOf("<r/>", heads("xs:int", circle))).toContain("SCHEMA_INVALID");
  });
});

describe("the use of an attribute", () => {
  it("cannot be prohibited with a fixed value, which 1.0 accepts", () => {
    const xsd = schema(root('<xs:attribute name="a" use="prohibited" fixed="1"/>'));
    expect(codesOf("<r/>", xsd)).toEqual(INVALID);
    expect(codesOf("<r/>", xsd, "1.0")).toEqual([]);
  });

  it("can require an xsi: attribute", () => {
    const xsd = schema(
      `<xs:import namespace="http://www.w3.org/2001/XMLSchema-instance"/>
       <xs:complexType name="t"><xs:attribute ref="xsi:type" use="required"/></xs:complexType>
       <xs:element name="r" type="t"/>`,
      XSI,
    );
    expect(codesOf(`<r ${XSI} xsi:type="t"/>`, xsd)).toEqual([]);
    expect(codesOf("<r/>", xsd)).toEqual(["ATTRIBUTE_MISSING"]);
  });
});
