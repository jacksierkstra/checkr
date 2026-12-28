import { Checkr } from "@lib/core/main";

const TYPES = `
  <xs:simpleType name="Ints"><xs:list itemType="xs:int"/></xs:simpleType>
  <xs:simpleType name="Tokens"><xs:restriction base="xs:NMTOKENS"/></xs:simpleType>`;

const codes = (xml: string, body: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${TYPES}${body}</xs:schema>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

const restrict = (base: string, facets: string) =>
  `<xs:restriction base="${base}">${facets}</xs:restriction>`;
const element = (attributes: string) =>
  `<xs:element name="r"><xs:complexType>${attributes}</xs:complexType></xs:element>`;
const namedType = (body: string) => `<xs:simpleType name="T">${body}</xs:simpleType>`;
const OF_TYPE_T = '<xs:attribute name="v" type="T"/>';
const MAX_2 = '<xs:maxLength value="2"/>';

const inlineAttribute = (body: string) =>
  `<xs:attribute name="v"><xs:simpleType>${body}</xs:simpleType></xs:attribute>`;
const inline = (body: string) => element(inlineAttribute(body));
const local = (body: string) => namedType(body) + element(OF_TYPE_T);
const derived = (body: string) =>
  `<xs:simpleType name="Base">${body}</xs:simpleType>${local(restrict("Base", ""))}`;
const inlineOfNamed = (body: string) => namedType(body) + inline(restrict("T", ""));
const global = (body: string) =>
  namedType(body) + OF_TYPE_T + element('<xs:attribute ref="v" use="required"/>');
const grouped = (body: string) =>
  `${namedType(body)}<xs:attributeGroup name="G">${OF_TYPE_T}</xs:attributeGroup>${element('<xs:attributeGroup ref="G"/>')}`;
const inherited = (body: string) =>
  `${namedType(body)}<xs:complexType name="B">${OF_TYPE_T}</xs:complexType>${element(
    '<xs:complexContent><xs:extension base="B"/></xs:complexContent>',
  )}`;

const FORMS: [string, (body: string) => string][] = [
  ["an inline type", inline],
  ["a named type", local],
  ["a restriction of a named type", derived],
  ["an inline restriction of a named type", inlineOfNamed],
  ["the named type of a global attribute", global],
  ["a named type in an attribute group", grouped],
  ["a named type in a base type", inherited],
];

describe.each(FORMS)("the simple type of an attribute, as %s", (_form, declare) => {
  it.each([
    [
      "enumeration",
      restrict("xs:string", '<xs:enumeration value="a"/>'),
      ["a", "b"],
      "PATTERN_MISMATCH",
    ],
    ["pattern", restrict("xs:string", '<xs:pattern value="a+"/>'), ["aa", "b"], "PATTERN_MISMATCH"],
    ["length", restrict("xs:string", '<xs:length value="2"/>'), ["ab", "abc"], "RANGE_VIOLATION"],
    [
      "minLength",
      restrict("xs:string", '<xs:minLength value="2"/>'),
      ["ab", "a"],
      "RANGE_VIOLATION",
    ],
    ["maxLength", restrict("xs:string", MAX_2), ["ab", "abc"], "RANGE_VIOLATION"],
    [
      "minInclusive",
      restrict("xs:int", '<xs:minInclusive value="5"/>'),
      ["5", "4"],
      "RANGE_VIOLATION",
    ],
    [
      "minExclusive",
      restrict("xs:int", '<xs:minExclusive value="5"/>'),
      ["6", "5"],
      "RANGE_VIOLATION",
    ],
    ["built-in base type", restrict("xs:int", ""), ["5", "x"], "ATTRIBUTE_INVALID"],
    ["items of a list in a length", restrict("Ints", MAX_2), ["10 20", "1 2 3"], "RANGE_VIOLATION"],
    [
      "NMTOKENS in a length",
      restrict("xs:NMTOKENS", MAX_2),
      ["abc def", "a b c"],
      "RANGE_VIOLATION",
    ],
    [
      "named NMTOKENS in a length",
      restrict("Tokens", MAX_2),
      ["abc def", "a b c"],
      "RANGE_VIOLATION",
    ],
  ])("checks the %s", (_name, body, [valid, invalid], code) => {
    expect(codes(`<r v="${valid}"/>`, declare(body))).toEqual([]);
    expect(codes(`<r v="${invalid}"/>`, declare(body))).toEqual([code]);
  });
});

it("keeps the facets of the named type that a restriction does not repeat", () => {
  const schema =
    namedType(restrict("xs:string", `${MAX_2}<xs:pattern value="a+"/>`)) +
    inline(restrict("T", '<xs:maxLength value="1"/>'));
  expect(codes('<r v="a"/>', schema)).toEqual([]);
  expect(codes('<r v="aa"/>', schema)).toEqual(["RANGE_VIOLATION"]);
  expect(codes('<r v="b"/>', schema)).toEqual(["PATTERN_MISMATCH"]);
});

it("keeps the use, fixed and default of the attribute", () => {
  const typeT = namedType(restrict("xs:string", MAX_2));
  const required = typeT + element('<xs:attribute name="v" type="T" use="required"/>');
  const fixed = typeT + element('<xs:attribute name="v" type="T" fixed="ab"/>');
  expect(codes("<r/>", required)).toEqual(["ATTRIBUTE_MISSING"]);
  expect(codes('<r v="ac"/>', fixed)).toEqual(["ATTRIBUTE_INVALID"]);
});

it("does not take an element for the type of an attribute", () => {
  const schema = `<xs:element name="date" type="xs:int"/>${element('<xs:attribute name="v" type="xs:date"/>')}`;
  expect(codes('<r v="2026-01-31"/>', schema)).toEqual([]);
});

it.each([
  ["xs:NMTOKENS", "abc def"],
  ["Ints", "10 20"],
])("counts the items of a restriction of %s under xsi:type", (base, valid) => {
  const schema = `${namedType(restrict(base, MAX_2))}<xs:complexType name="C">${OF_TYPE_T}</xs:complexType>
    <xs:element name="r" type="xs:anyType"/>`;
  const xml = (value: string) =>
    `<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="C" v="${value}"/>`;
  expect(codes(xml(valid), schema)).toEqual([]);
  expect(codes(xml("1 2 3"), schema)).toEqual(["RANGE_VIOLATION"]);
});

const INT_ITEMS = '<xs:list itemType="xs:int"/>';
const INLINE_ITEMS = `<xs:list><xs:simpleType>${restrict("xs:int", '<xs:maxInclusive value="5"/>')}</xs:simpleType></xs:list>`;
const MEMBERS = '<xs:union memberTypes="xs:int xs:boolean"/>';
const INLINE_MEMBERS = `<xs:union memberTypes="xs:int"><xs:simpleType>${restrict("xs:string", '<xs:enumeration value="a"/>')}</xs:simpleType></xs:union>`;
const restrictInline = (body: string, facets: string) =>
  `<xs:restriction><xs:simpleType>${body}</xs:simpleType>${facets}</xs:restriction>`;

describe.each(FORMS)("the list or union of an attribute, as %s", (_form, declare) => {
  it.each([
    ["items", INT_ITEMS, ["1 2", " 1\n2 ", ""], ["1 x"]],
    ["items with facets", INLINE_ITEMS, ["1 5"], ["1 6", "x"]],
    ["members", MEMBERS, ["true", "1", " 7 "], ["x", "1 2"]],
    ["named and inline members", INLINE_MEMBERS, ["a", "3"], ["b"]],
  ])("checks the %s", (_name, body, valid, invalid) => {
    for (const value of valid) expect(codes(`<r v="${value}"/>`, declare(body))).toEqual([]);
    for (const value of invalid) {
      expect(codes(`<r v="${value}"/>`, declare(body))).toEqual(["ATTRIBUTE_INVALID"]);
    }
  });

  it("counts the items of a restricted anonymous list", () => {
    const schema = declare(restrictInline(INT_ITEMS, MAX_2));
    expect(codes('<r v="10 20"/>', schema)).toEqual([]);
    expect(codes('<r v="1 2 3"/>', schema)).toEqual(["RANGE_VIOLATION"]);
    expect(codes('<r v="1 x"/>', schema)).toEqual(["ATTRIBUTE_INVALID"]);
  });
});

describe.each([
  ["an inline", inlineAttribute],
  ["a named", () => OF_TYPE_T],
])("an attribute with %s type that a restriction declares again", (_form, attributeOf) => {
  it.each([
    ["list", restrictInline(INT_ITEMS, MAX_2), ["10 20"], ["1 x"]],
    ["union", MEMBERS, ["true"], ["x"]],
    ["built-in type", restrict("xs:int", ""), [" 1 "], ["x"]],
  ])("keeps its %s", (_name, body, valid, invalid) => {
    const schema = `${namedType(body)}<xs:complexType name="B">${attributeOf(body)}</xs:complexType>${element(
      '<xs:complexContent><xs:restriction base="B"><xs:attribute name="v" use="required"/></xs:restriction></xs:complexContent>',
    )}`;
    for (const value of valid) expect(codes(`<r v="${value}"/>`, schema)).toEqual([]);
    for (const value of invalid) {
      expect(codes(`<r v="${value}"/>`, schema)).toEqual(["ATTRIBUTE_INVALID"]);
    }
  });
});
