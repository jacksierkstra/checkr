import { Checkr } from "@lib/core/main";

const codesOf = (attributes: string, content: string) =>
  new Checkr()
    .validate(
      `<Item ${attributes}/>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="Item"><xs:complexType>${content}</xs:complexType></xs:element></xs:schema>`,
    )
    .errors.map((error) => error.code);

describe("the attributes of an element", () => {
  const INVALID = "ATTRIBUTE_INVALID";
  const id = (more: string) => `<xs:attribute name="id" ${more}/>`;

  it.each([
    ['id="1"', 'type="xs:string" use="required"', []],
    ["", 'type="xs:string" use="required"', ["ATTRIBUTE_MISSING"]],
    ["", 'type="xs:string"', []],
    ["", 'type="xs:int" default="1"', []],
    ['id="a"', 'type="xs:string" fixed="b"', [INVALID]],
    ['id="1.0"', 'type="xs:decimal" fixed="1"', []],
    ['id="1" other="x"', 'type="xs:string"', [INVALID]],
    ['id="1" xmlns:p="urn:p"', 'type="xs:string"', []],
    ['id="abc"', 'type="xs:integer"', [INVALID]],
    ['id="3.14"', 'type="xs:decimal"', []],
    ['id="abc"', 'type="xs:decimal"', [INVALID]],
    ['id="yes"', 'type="xs:boolean"', [INVALID]],
    ['id="2024-01-15T10:30:00Z"', 'type="xs:dateTime"', []],
    ['id="2024-01-15"', 'type="xs:dateTime"', [INVALID]],
    ['id="0"', 'type="xs:positiveInteger"', [INVALID]],
    ['id="valid"', 'type="xs:NCName"', []],
    ['id="1invalid"', 'type="xs:NCName"', [INVALID]],
  ])("'%s' declared as '%s' gives %j", (attributes, declaration, expected) => {
    expect(codesOf(attributes, id(declaration))).toEqual(expected);
  });

  it.each([
    ["50", '<xs:minInclusive value="0"/><xs:maxInclusive value="100"/>', []],
    ["-1", '<xs:minInclusive value="0"/><xs:maxInclusive value="100"/>', ["RANGE_VIOLATION"]],
    ["100", '<xs:minExclusive value="0"/><xs:maxExclusive value="100"/>', ["RANGE_VIOLATION"]],
    ["3", '<xs:enumeration value="1"/><xs:enumeration value="2"/>', ["PATTERN_MISMATCH"]],
    ["2.0", '<xs:enumeration value="1"/><xs:enumeration value="2"/>', []],
  ])("the value %s with facets %s gives %j", (value, facets, expected) => {
    const type = `<xs:simpleType><xs:restriction base="xs:decimal">${facets}</xs:restriction></xs:simpleType>`;
    expect(codesOf(`id="${value}"`, `<xs:attribute name="id">${type}</xs:attribute>`)).toEqual(
      expected,
    );
  });

  it("are not allowed on an element with a simple type, other than those of xsi", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="Item" type="xs:string"/></xs:schema>`;
    const xsi = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="a b"';
    const codes = (attributes: string) =>
      new Checkr().validate(`<Item ${attributes}/>`, xsd).errors.map((error) => error.code);
    expect(codes(xsi)).toEqual([]);
    expect(codes('id="1"')).toEqual([INVALID]);
  });
});

describe("the value of an empty attribute", () => {
  function codes(attribute: string, xml: string) {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="r"><xs:complexType>${attribute}</xs:complexType></xs:element>
    </xs:schema>`;
    return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
  }
  const nonEmptyString = `<xs:attribute name="a"><xs:simpleType>
    <xs:restriction base="xs:string"><xs:minLength value="1"/></xs:restriction>
  </xs:simpleType></xs:attribute>`;

  it.each([
    ["xs:int", '<xs:attribute name="a" type="xs:int"/>', ["ATTRIBUTE_INVALID"]],
    ["xs:string with minLength 1", nonEmptyString, ["RANGE_VIOLATION"]],
    ["required xs:string", '<xs:attribute name="a" type="xs:string" use="required"/>', []],
    [
      "required xs:int",
      '<xs:attribute name="a" type="xs:int" use="required"/>',
      ["ATTRIBUTE_INVALID"],
    ],
    ["optional xs:string", '<xs:attribute name="a" type="xs:string"/>', []],
    ["xs:anyURI", '<xs:attribute name="a" type="xs:anyURI"/>', []],
    [
      "xs:int with a default",
      '<xs:attribute name="a" type="xs:int" default="1"/>',
      ["ATTRIBUTE_INVALID"],
    ],
  ])("is checked for %s", (_name, attribute, expected) => {
    expect(codes(attribute, '<r a=""/>')).toEqual(expected);
  });

  it("does not hide that a required attribute is absent", () => {
    const attribute = '<xs:attribute name="a" type="xs:string" use="required"/>';
    expect(codes(attribute, "<r/>")).toEqual(["ATTRIBUTE_MISSING"]);
  });
});
