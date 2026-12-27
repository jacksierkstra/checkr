import { Checkr } from "@lib/core/main";

const TYPES = `
  <xs:simpleType name="Two"><xs:restriction base="xs:string"><xs:length value="2"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="Ints"><xs:list itemType="xs:int"/></xs:simpleType>
  <xs:simpleType name="Decimals"><xs:list itemType="xs:decimal"/></xs:simpleType>
  <xs:simpleType name="Either"><xs:union memberTypes="xs:int xs:boolean"/></xs:simpleType>
  <xs:simpleType name="Tokens"><xs:restriction base="xs:NMTOKENS"/></xs:simpleType>`;

const listOf = (item: string) => `<xs:list><xs:simpleType>${item}</xs:simpleType></xs:list>`;
const restrict = (base: string, facets: string) =>
  `<xs:restriction base="${base}">${facets}</xs:restriction>`;
const MAX_2 = '<xs:maxLength value="2"/>';
const LETTER_A = restrict("xs:string", `${MAX_2}<xs:pattern value="a+"/>`);
const SMALL_INT = restrict("xs:int", '<xs:maxInclusive value="9"/>');

const codes = (value: string, declaration: string, attributes = ""): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${TYPES}${declaration}</xs:schema>`;
  return new Checkr()
    .validate(`<v ${attributes}>${value}</v>`, xsd)
    .errors.map((error) => error.code);
};

const named = (body: string) =>
  `<xs:simpleType name="T">${body}</xs:simpleType><xs:element name="v" type="T"/>`;
const derived = (body: string) =>
  `<xs:simpleType name="Base">${body}</xs:simpleType>${named(restrict("Base", ""))}`;
const inline = (body: string) =>
  `<xs:element name="v"><xs:simpleType>${body}</xs:simpleType></xs:element>`;

describe.each([
  ["a named type", named],
  ["a restriction of a named type", derived],
  ["an inline type", inline],
])("the simple type of an element, as %s", (_form, declare) => {
  it.each([
    ["length", restrict("xs:string", '<xs:length value="2"/>'), ["ab", "abc"], "RANGE_VIOLATION"],
    ["length of another named type", restrict("Two", ""), ["ab", "abc"], "RANGE_VIOLATION"],
    ["white space in a length", restrict("xs:string", MAX_2), ["a ", " a "], "RANGE_VIOLATION"],
    [
      "whiteSpace",
      restrict("xs:string", '<xs:whiteSpace value="collapse"/><xs:pattern value="a b"/>'),
      [" a  b ", "ab"],
      "PATTERN_MISMATCH",
    ],
    ["list items", '<xs:list itemType="xs:int"/>', ["1 2", "1 x"], "TYPE_MISMATCH"],
    ["list items of another named type", restrict("Ints", ""), ["1 2", "1 x"], "TYPE_MISMATCH"],
    ["items in a length", restrict("Decimals", MAX_2), ["1.5 2.5", "1 2 3"], "RANGE_VIOLATION"],
    [
      "NMTOKENS in a length",
      restrict("xs:NMTOKENS", MAX_2),
      ["abc def", "a b c"],
      "RANGE_VIOLATION",
    ],
    [
      "ENTITIES in a length",
      restrict("xs:ENTITIES", MAX_2),
      ["abc def", "a b c"],
      "RANGE_VIOLATION",
    ],
    [
      "named NMTOKENS in a length",
      restrict("Tokens", MAX_2),
      ["abc def", "a b c"],
      "RANGE_VIOLATION",
    ],
    ["facets of inline list items", listOf(LETTER_A), ["a aa aa", "a aaa"], "TYPE_MISMATCH"],
    [
      "union members",
      '<xs:union memberTypes="xs:int xs:boolean"/>',
      ["true", "x"],
      "TYPE_MISMATCH",
    ],
    [
      "inline union members",
      `<xs:union><xs:simpleType>${SMALL_INT}</xs:simpleType><xs:simpleType>${LETTER_A}</xs:simpleType></xs:union>`,
      ["aa", "aaa"],
      "TYPE_MISMATCH",
    ],
    [
      "enumeration of a union",
      restrict("Either", '<xs:enumeration value="1"/><xs:enumeration value="true"/>'),
      ["true", "2"],
      "TYPE_MISMATCH",
    ],
    [
      "pattern of a union",
      restrict("Either", '<xs:pattern value="\\d"/>'),
      ["1", "12"],
      "PATTERN_MISMATCH",
    ],
  ])("checks the %s", (_name, body, [valid, invalid], code) => {
    expect(codes(valid, declare(body))).toEqual([]);
    expect(codes(invalid, declare(body))).toEqual([code]);
  });

  it("accepts every value for an inline union member that is a list", () => {
    const body = `<xs:union memberTypes="xs:int"><xs:simpleType><xs:list itemType="xs:int"/></xs:simpleType></xs:union>`;
    expect(codes("1 2", declare(body))).toEqual([]);
  });
});

it.each(["", "p:"])("counts the items of NMTOKENS under the prefix '%s'", (prefix) => {
  const xsd = `<schema xmlns="http://www.w3.org/2001/XMLSchema" xmlns:p="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" targetNamespace="urn:t">
    <element name="v" type="t:T"/>
    <simpleType name="T"><restriction base="${prefix}NMTOKENS"><length value="2"/></restriction></simpleType>
  </schema>`;
  const validate = (value: string) =>
    new Checkr().validate(`<v xmlns="urn:t">${value}</v>`, xsd).errors.map((error) => error.code);
  expect(validate("abc def")).toEqual([]);
  expect(validate("ab")).toEqual(["RANGE_VIOLATION"]);
});

it("blocks a list in xsi:type when the element blocks restriction", () => {
  const xsi = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="Ints"';
  const declaration = '<xs:element name="v" type="xs:int" block="restriction"/>';
  expect(codes("1", declaration, xsi)).toEqual(["DERIVATION_BLOCKED"]);
});
