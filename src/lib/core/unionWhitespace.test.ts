import { Checkr } from "@lib/core/main";

const codes = (xml: string, body: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${body}</xs:schema>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

const inlineMember = (base: string, facets = "") =>
  `<xs:simpleType><xs:restriction base="${base}">${facets}</xs:restriction></xs:simpleType>`;
const named = (memberTypes: string) => `<xs:union memberTypes="${memberTypes}"/>`;
const inline = (...members: string[]) => `<xs:union>${members.join("")}</xs:union>`;
const whiteSpace = (value: string) => `<xs:whiteSpace value="${value}"/>`;

const restricted = (union: string, facet: string) =>
  `<xs:simpleType name="U">${union}</xs:simpleType>
   <xs:simpleType name="T"><xs:restriction base="U">${facet}</xs:restriction></xs:simpleType>`;
const attribute = (rest = "") =>
  `<xs:element name="r"><xs:complexType><xs:attribute name="v" type="T"${rest}/></xs:complexType></xs:element>`;
const element = (rest = "") => `<xs:element name="r" type="T"${rest}/>`;

const LIST_MEMBER = '<xs:simpleType><xs:list itemType="xs:int"/></xs:simpleType>';
const SEVEN = '<xs:enumeration value="7"/>';
const SPACED_SEVEN = '<xs:enumeration value=" 7 "/>';
const DIGIT = String.raw`<xs:pattern value="\d"/>`;

const HOLDERS: [string, (rest?: string) => string, (value: string) => string, string][] = [
  ["an element", element, (value) => `<r>${value}</r>`, "TYPE_MISMATCH"],
  ["an attribute", attribute, (value) => `<r v="${value}"/>`, "ATTRIBUTE_INVALID"],
];

describe.each(HOLDERS)("the whitespace of a union on %s", (_holder, declare, xml, fixedCode) => {
  it.each([
    ["enumeration, named", named("xs:int xs:boolean"), SEVEN, true],
    ["pattern, named", named("xs:int xs:boolean"), DIGIT, true],
    ["pattern, named string", named("xs:string"), DIGIT, false],
    ["enumeration, inline", inline(inlineMember("xs:int")), SEVEN, true],
    ["pattern, inline", inline(inlineMember("xs:int")), DIGIT, true],
    ["pattern, inline string", inline(inlineMember("xs:string")), DIGIT, false],
    ["enumeration value with spaces", named("xs:int"), SPACED_SEVEN, true],
    ["collapse facet", inline(inlineMember("xs:string", whiteSpace("collapse"))), DIGIT, true],
    ["replace facet", inline(inlineMember("xs:string", whiteSpace("replace"))), DIGIT, false],
    ["inline list", inline(LIST_MEMBER), DIGIT, true],
    ["first member decides: int", named("xs:int xs:string"), DIGIT, true],
    ["first member decides: string", named("xs:string xs:int"), DIGIT, false],
  ])("%s", (_name, union, facet, valid) => {
    const errors = codes(xml(" 7 "), restricted(union, facet) + declare());
    if (valid) expect(errors).toEqual([]);
    else expect(errors).toEqual(["PATTERN_MISMATCH"]);
  });

  it("applies to both sides of a fixed value", () => {
    const schema = (union: string) => restricted(union, "") + declare(' fixed="7"');
    expect(codes(xml(" 7 "), schema(named("xs:int")))).toEqual([]);
    expect(codes(xml(" 7 "), schema(named("xs:string")))).toEqual([fixedCode]);
    expect(codes(xml("8"), schema(named("xs:int")))).toEqual([fixedCode]);
  });
});
