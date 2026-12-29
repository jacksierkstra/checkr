import { Checkr } from "@lib/core/main";

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
const checkr = new Checkr();

function makeSchema(extra: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  ${extra}
</xs:schema>`;
}

describe("a complex type in xsi:type", () => {
  const shapes = (attributes: string, typeAttributes = "") =>
    makeSchema(`
      <xs:element name="shape" type="Shape" ${attributes}/>
      <xs:complexType name="Shape" ${typeAttributes}>
        <xs:sequence><xs:element name="color" type="xs:string" minOccurs="0"/></xs:sequence>
      </xs:complexType>
      <xs:complexType name="Circle"><xs:complexContent><xs:extension base="Shape">
        <xs:sequence><xs:element name="radius" type="xs:decimal"/></xs:sequence>
      </xs:extension></xs:complexContent></xs:complexType>
      <xs:complexType name="Colored"><xs:complexContent><xs:restriction base="Shape">
        <xs:sequence><xs:element name="color" type="xs:string"/></xs:sequence>
      </xs:restriction></xs:complexContent></xs:complexType>
      <xs:complexType name="Other"><xs:sequence><xs:element name="foo"/></xs:sequence></xs:complexType>`);
  const COLOR = "<color>red</color>";
  const CIRCLE = `${COLOR}<radius>5.0</radius>`;

  it.each([
    ["", "Circle", CIRCLE, []],
    ["", "Colored", COLOR, []],
    ["", "Colored", "", ["MISSING_REQUIRED_ELEMENT"]],
    ["", "Circle", COLOR, ["MISSING_REQUIRED_ELEMENT"]],
    ["", "Circle", "<radius>x</radius>", ["TYPE_MISMATCH"]],
    ["", "Other", "<foo/>", ["TYPE_MISMATCH"]],
    ["", "NonExistent", COLOR, ["TYPE_MISMATCH"]],
    ['block="extension"', "Circle", CIRCLE, ["DERIVATION_BLOCKED"]],
    ['block="extension"', "Colored", COLOR, []],
    ['block="restriction"', "Colored", COLOR, ["DERIVATION_BLOCKED"]],
    ['block="#all"', "Circle", CIRCLE, ["DERIVATION_BLOCKED"]],
  ])("on an element with '%s': %s with %s gives %j", (attributes, type, content, expected) => {
    // The prefix is the choice of the author
    for (const prefix of ["xsi", "inst"]) {
      const xml = `<shape ${XSI.replace(":xsi", `:${prefix}`)} ${prefix}:type="${type}">${content}</shape>`;
      expect(checkr.validate(xml, shapes(attributes)).errors.map((e) => e.code)).toEqual(expected);
    }
  });

  it("can stand in for an abstract type", () => {
    const xsd = shapes("", 'abstract="true"');
    const xml = `<shape ${XSI} xsi:type="Circle">${CIRCLE}</shape>`;
    expect(checkr.validate(xml, xsd).errors).toEqual([]);
    const without = checkr.validate(`<shape>${COLOR}</shape>`, xsd).errors;
    expect(without.map((e) => e.code)).toEqual(["ABSTRACT_ELEMENT"]);
  });

  it("is an error when it is unknown, also when the document names a schema for it", () => {
    const names = `${XSI} xsi:schemaLocation="urn:o o.xsd" xmlns:o="urn:o" xsi:type="o:T"`;
    const codes = (name: string) =>
      checkr.validate(`<${name} ${names}><foo/></${name}>`, shapes("")).errors.map((e) => e.code);
    expect(codes("shape")).toEqual(["TYPE_MISMATCH"]);
    // Nothing says what this element must be
    expect(codes("unknown")).toEqual([]);
  });
});

describe.each(["xs", "xsd"])("xsi:type — declared simple type, prefix %s", (prefix) => {
  const schema = (declaration: string) =>
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="v" ${declaration}/>
      <xs:element name="r"><xs:complexType><xs:sequence><xs:element ref="v"/></xs:sequence></xs:complexType></xs:element>
      <xs:simpleType name="base"><xs:restriction base="xs:int"><xs:maxInclusive value="10"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="A"><xs:restriction base="base"><xs:enumeration value="1"/><xs:enumeration value="2"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="R"><xs:restriction base="A"><xs:enumeration value="1"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="B"><xs:restriction base="xs:string"><xs:maxLength value="3"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="Nested"><xs:restriction><xs:simpleType><xs:restriction base="xs:int"/></xs:simpleType></xs:restriction></xs:simpleType>
      <xs:simpleType name="List"><xs:list itemType="A"/></xs:simpleType>
      <xs:simpleType name="Union"><xs:union memberTypes="A B"/></xs:simpleType>
      <xs:complexType name="E"><xs:simpleContent><xs:extension base="A"><xs:attribute name="a"/></xs:extension></xs:simpleContent></xs:complexType>
      <xs:complexType name="E2"><xs:simpleContent><xs:extension base="E"/></xs:simpleContent></xs:complexType>
      <xs:complexType name="C"><xs:sequence><xs:element name="x" minOccurs="0"/></xs:sequence></xs:complexType>
    </xs:schema>`.replace(/(<\/?|="|xmlns:)xs(?=[:=])/g, `$1${prefix}`);

  const codes = (declaration: string, type: string, value: string) => {
    const v = `<v xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="${type}">${value}</v>`;
    const [direct, byRef] = [v, `<r>${v}</r>`].map((xml) =>
      checkr.validate(xml, schema(declaration)).errors.map((error) => error.code),
    );
    expect(byRef).toEqual(direct);
    return direct;
  };

  it.each([
    ["A", "base", "9"],
    ["A", "base", "1"],
    ["A", "B", "x"],
    ["A", "List", "1 2"],
    ["A", "Union", "1"],
    ["A", "C", ""],
    ["xs:int", "B", "x"],
    ["xs:int", "B", "1"],
    ["xs:short", "A", "1"],
    ["xs:anySimpleType", "C", ""],
  ])("rejects for %s the type %s that does not derive from it", (declared, type, value) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual(["TYPE_MISMATCH"]);
  });

  it.each([
    ["A", "A", "2"],
    ["A", "R", "1"],
    ["A", "E", "2"],
    ["A", "E2", "2"],
    ["base", "R", "1"],
    ["xs:int", "R", "1"],
    ["xs:int", "Nested", "1"],
    ["xs:int", "E", "1"],
    ["xs:integer", "A", "1"],
    ["xs:decimal", "A", "1"],
    ["xs:anySimpleType", "A", "1"],
    ["xs:anySimpleType", "List", "1 2"],
    ["xs:anySimpleType", "Union", "1"],
    ["xs:anyType", "A", "1"],
    ["xs:anyType", "List", "1 2"],
    ["xs:anyType", "E", "1"],
    ["xs:anyType", "C", "<x/>"],
  ])("accepts for %s the derived type %s", (declared, type, value) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual([]);
  });

  it.each([
    ["A", "R", "2", "TYPE_MISMATCH"],
    ["A", "E", "9", "TYPE_MISMATCH"],
    ["A", "E2", "9", "TYPE_MISMATCH"],
    ["xs:int", "E", "9", "TYPE_MISMATCH"],
    ["xs:string", "B", "abcd", "RANGE_VIOLATION"],
  ])("checks for %s the facets of the derived type %s", (declared, type, value, code) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual([code]);
  });

  it.each([
    ["A", "restriction", "R"],
    ["A", "#all", "R"],
    ["A", "extension", "E"],
    ["A", "extension", "E2"],
    ["xs:int", "restriction", "A"],
    ["A", "restriction", "base"],
  ])("reports for %s with block='%s' the type %s", (declared, block, type) => {
    expect(codes(`type="${declared}" block="${block}"`, type, "1")).toEqual(["DERIVATION_BLOCKED"]);
  });

  it.each([
    ["A", "#all", "A"],
    ["A", "extension", "R"],
    ["A", "restriction", "E"],
  ])("accepts for %s with block='%s' the type %s", (declared, block, type) => {
    expect(codes(`type="${declared}" block="${block}"`, type, "1")).toEqual([]);
  });
});

it("tells a type of the schema from the built-in one with the same name", () => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" targetNamespace="urn:t">
    <xs:element name="v" type="t:token"/>
    <xs:simpleType name="token"><xs:list itemType="xs:int"/></xs:simpleType>
    <xs:simpleType name="B"><xs:restriction base="xs:token"/></xs:simpleType>
  </xs:schema>`;
  const xml = `<v xmlns="urn:t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="B">1</v>`;
  expect(checkr.validate(xml, xsd).errors.map((error) => error.code)).toEqual(["TYPE_MISMATCH"]);
});

it("does not read the elements of a mixed type into xs:simpleContent that restricts it", () => {
  const xsd = makeSchema(`
    <xs:element name="v" type="M"/>
    <xs:complexType name="M" mixed="true"><xs:sequence><xs:element name="x" type="xs:string" minOccurs="0"/></xs:sequence></xs:complexType>
    <xs:complexType name="S"><xs:simpleContent><xs:restriction base="M">
      <xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType>
    </xs:restriction></xs:simpleContent></xs:complexType>`);
  const xml = `<v xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="S">text</v>`;
  expect(checkr.validate(xml, xsd).errors).toEqual([]);
});

// D is a simple type; E has xs:simpleContent, so it resolves through an extension
describe.each(["D", "E"])(
  "what the element declares next to its type, under xsi:type %s",
  (type) => {
    const xsd = (declaration: string) =>
      makeSchema(`
      <xs:element name="r"><xs:complexType><xs:sequence>
        <xs:element name="k" type="T" ${declaration}/>
      </xs:sequence></xs:complexType></xs:element>
      <xs:simpleType name="T"><xs:restriction base="xs:int"/></xs:simpleType>
      <xs:simpleType name="D"><xs:restriction base="T"><xs:maxInclusive value="9"/></xs:restriction></xs:simpleType>
      <xs:complexType name="E"><xs:simpleContent><xs:extension base="D"/></xs:simpleContent></xs:complexType>`);

    it.each([
      ['default="5"', "", "", []],
      ['default="5"', "", "4", []],
      ['fixed="5"', "", "", []],
      ['fixed="5"', "", "5", []],
      ['fixed="5"', "", "4", ["TYPE_MISMATCH"]],
      ['nillable="true"', 'xsi:nil="true"', "", []],
      ["", 'xsi:nil="true"', "", ["NIL_NOT_ALLOWED"]],
      ["", "", "", ["TYPE_MISMATCH"]],
    ])("checks %s with %s and the value '%s'", (declaration, nil, value, expected) => {
      const xml = `<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><k xsi:type="${type}" ${nil}>${value}</k></r>`;
      expect(checkr.validate(xml, xsd(declaration)).errors.map((e) => e.code)).toEqual(expected);
    });
  },
);
