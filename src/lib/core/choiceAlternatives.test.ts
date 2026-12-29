import { Checkr } from "@lib/core/main";

const GLOBALS = `
  <xs:simpleType name="Small"><xs:restriction base="xs:int"><xs:maxInclusive value="9"/></xs:restriction></xs:simpleType>
  <xs:complexType name="Complex">
    <xs:sequence><xs:element name="n" type="xs:int"/></xs:sequence>
    <xs:attribute name="id" use="required"/>
  </xs:complexType>`;
const ALTERNATIVES = `
  <xs:element name="builtin" type="xs:int"/>
  <xs:element name="small" type="Small"/>
  <xs:element name="complex" type="Complex"/>`;

const codes = (children: string, content: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${GLOBALS}
    <xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element></xs:schema>`;
  return new Checkr().validate(`<r>${children}</r>`, xsd).errors.map((error) => error.code);
};

describe("the alternatives of a choice", () => {
  it.each([
    ["<builtin>1</builtin>", []],
    ["<builtin>x</builtin>", ["TYPE_MISMATCH"]],
    ["<small>9</small>", []],
    ["<small>x</small>", ["TYPE_MISMATCH"]],
    ["<small>10</small>", ["RANGE_VIOLATION"]],
    ['<complex id="1"><n>1</n></complex>', []],
    ["<complex><n>1</n></complex>", ["ATTRIBUTE_MISSING"]],
    ['<complex id="1"/>', ["MISSING_REQUIRED_ELEMENT"]],
    ['<complex id="1"><n>x</n></complex>', ["TYPE_MISMATCH"]],
  ])("are checked like an element of a sequence: %s gives %j", (child, expected) => {
    const optional = ALTERNATIVES.replaceAll("<xs:element", '<xs:element minOccurs="0"');
    expect(codes(child, `<xs:choice>${ALTERNATIVES}</xs:choice>`)).toEqual(expected);
    expect(codes(child, `<xs:sequence>${optional}</xs:sequence>`)).toEqual(expected);
  });

  const COUNTED = `<xs:element name="a" minOccurs="2" maxOccurs="3"/><xs:element name="b"/>`;
  const OPTIONAL = `<xs:element name="a" minOccurs="0"/><xs:element name="b"/>`;

  it.each([
    [COUNTED, "<a/>", ["CHOICE_VIOLATION"]],
    [COUNTED, "<a/><a/>", []],
    [COUNTED, "<a/><a/><a/>", []],
    [COUNTED, "<a/><a/><a/><a/>", ["CHOICE_VIOLATION"]],
    [COUNTED, "<b/>", []],
    [COUNTED, "<a/><a/><b/>", ["CHOICE_VIOLATION"]],
    [COUNTED, "", ["CHOICE_VIOLATION"]],
    [OPTIONAL, "", []],
  ])(
    "have their own occurrence in a choice that occurs once: %s with '%s'",
    (alts, xml, expected) => {
      expect(codes(xml, `<xs:choice>${alts}</xs:choice>`)).toEqual(expected);
    },
  );

  it("keep their own occurrence in a choice that repeats", () => {
    const content = `<xs:choice maxOccurs="unbounded">${COUNTED}</xs:choice>`;
    expect(codes("<a/><a/><b/><a/><a/><a/><a/>", content)).toEqual([]);
    expect(codes("<a/><b/>", content)).toEqual(["CHOICE_VIOLATION"]);
  });
});
