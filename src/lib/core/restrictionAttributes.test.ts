import { Checkr } from "@lib/core/main";

const GLOBALS = `
  <xs:attribute name="g" type="xs:int"/>
  <xs:attributeGroup name="G"><xs:attribute ref="g" use="required"/></xs:attributeGroup>
  <xs:attributeGroup name="b"><xs:attribute name="b" use="prohibited"/></xs:attributeGroup>
  <xs:complexType name="Base">
    <xs:attribute name="b" type="xs:int"/>
    <xs:attribute ref="g"/>
    <xs:attribute name="i" type="xs:string"/>
    <xs:attribute name="q" type="xs:string" use="required"/>
  </xs:complexType>`;

const restriction = (base: string, attributes: string) =>
  `<xs:complexContent><xs:restriction base="${base}">${attributes}</xs:restriction></xs:complexContent>`;
const inPlace = (attributes: string) =>
  `<xs:element name="r"><xs:complexType>${restriction("Base", attributes)}</xs:complexType></xs:element>`;
const named = (attributes: string) =>
  `<xs:complexType name="R">${restriction("Base", attributes)}</xs:complexType><xs:element name="r" type="R"/>`;
const ofRestriction = (attributes: string) =>
  `<xs:complexType name="M">${restriction("Base", attributes)}</xs:complexType>
   <xs:element name="r"><xs:complexType>${restriction("M", '<xs:attribute name="i" type="xs:string"/>')}</xs:complexType></xs:element>`;
const restrictedAgain = (attributes: string) =>
  `<xs:complexType name="M">${restriction("Base", '<xs:attribute name="b" type="xs:int"/>')}</xs:complexType>
   <xs:element name="r"><xs:complexType>${restriction("M", attributes)}</xs:complexType></xs:element>`;

const validate = (xml: string, body: string) =>
  new Checkr().validate(
    xml,
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${GLOBALS}${body}</xs:schema>`,
  ).errors;
const codes = (xml: string, body: string) => validate(xml, body).map((error) => error.code);

const REQUIRED_B = '<xs:attribute name="b" type="xs:int" use="required"/>';
const TYPELESS_B = '<xs:attribute name="b" use="required"/>';
const PROHIBITED_B = '<xs:attribute name="b" use="prohibited"/>';
const REF_G = '<xs:attribute ref="g"/>';
const REQUIRED_G = '<xs:attribute ref="g" use="required"/>';
const GROUP = '<xs:attributeGroup ref="G"/>';
const PROHIBITING_GROUP = '<xs:attributeGroup ref="b"/>';
const EMPTY_FIXED = '<xs:attribute name="i" type="xs:string" fixed=""/>';

describe.each([
  ["in place", inPlace],
  ["in a named type", named],
  ["of a restriction", restrictedAgain],
])("the attributes of an xs:complexContent restriction, %s", (_form, declare) => {
  it.each([
    ["an inherited attribute", REQUIRED_B, '<r b="1" q="1"/>', []],
    ["a missing inherited attribute", REQUIRED_B, '<r b="1"/>', ["ATTRIBUTE_MISSING"]],
    ["a missing attribute made required", REQUIRED_B, '<r q="1"/>', ["ATTRIBUTE_MISSING"]],
    ["the base type of one without a type", TYPELESS_B, '<r q="1" b="x"/>', ["ATTRIBUTE_INVALID"]],
    ["a valid ref", REF_G, '<r q="1" g="1"/>', []],
    ["an invalid ref", REF_G, '<r q="1" g="x"/>', ["ATTRIBUTE_INVALID"]],
    ["a missing required ref", REQUIRED_G, '<r q="1"/>', ["ATTRIBUTE_MISSING"]],
    ["a missing attribute of a group", GROUP, '<r q="1"/>', ["ATTRIBUTE_MISSING"]],
    ["an invalid attribute of a group", GROUP, '<r q="1" g="x"/>', ["ATTRIBUTE_INVALID"]],
    ["a valid attribute of a group", GROUP, '<r q="1" g="1"/>', []],
    ["an absent prohibited attribute", PROHIBITED_B, '<r q="1"/>', []],
    ["a prohibited attribute", PROHIBITED_B, '<r q="1" b="1"/>', ["ATTRIBUTE_INVALID"]],
    ["a prohibition in a group, without effect", PROHIBITING_GROUP, '<r q="1" b="1"/>', []],
    ["the base attribute then", PROHIBITING_GROUP, '<r q="1" b="x"/>', ["ATTRIBUTE_INVALID"]],
    ["an empty fixed value", EMPTY_FIXED, '<r q="1" i="x"/>', ["ATTRIBUTE_INVALID"]],
  ])("checks %s", (_case, attributes, xml, expected) => {
    expect(codes(xml, declare(attributes))).toEqual(expected);
  });

  it("checks an inline type", () => {
    const body = declare(
      '<xs:attribute name="i"><xs:simpleType><xs:restriction base="xs:string"><xs:maxLength value="2"/></xs:restriction></xs:simpleType></xs:attribute>',
    );
    expect(codes('<r q="1" i="ab"/>', body)).toEqual([]);
    expect(validate('<r q="1" i="abc"/>', body)).toMatchObject([
      { code: "RANGE_VIOLATION", expected: 2, actual: 3 },
    ]);
  });
});

describe("a restriction of a restriction", () => {
  it.each([
    ["requires what the first one requires", REQUIRED_B, '<r q="1"/>', ["ATTRIBUTE_MISSING"]],
    ["requires the group of the first one", GROUP, '<r q="1"/>', ["ATTRIBUTE_MISSING"]],
    ["keeps the ref of the first one", REF_G, '<r q="1" g="x"/>', ["ATTRIBUTE_INVALID"]],
    ["prohibits what the first one does", PROHIBITED_B, '<r q="1" b="1"/>', ["ATTRIBUTE_INVALID"]],
    ["inherits the rest", PROHIBITED_B, '<r q="1" g="1" i="x"/>', []],
  ])("%s", (_case, attributes, xml, expected) => {
    expect(codes(xml, ofRestriction(attributes))).toEqual(expected);
  });
});

describe("an xs:simpleContent restriction", () => {
  it("rejects a prohibited attribute when no other is left", () => {
    const body = `
      <xs:complexType name="S"><xs:simpleContent><xs:extension base="xs:string">
        <xs:attribute name="b" type="xs:int"/></xs:extension></xs:simpleContent></xs:complexType>
      <xs:element name="r"><xs:complexType><xs:simpleContent>
        <xs:restriction base="S">${PROHIBITED_B}</xs:restriction></xs:simpleContent></xs:complexType></xs:element>`;
    expect(codes('<r b="1">x</r>', body)).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codes("<r>x</r>", body)).toEqual([]);
  });
});
