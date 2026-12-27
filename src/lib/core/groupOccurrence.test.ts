import { Checkr } from "@lib/core/main";

const REQUIRED = "MISSING_REQUIRED_ELEMENT";
const OCCURRENCE = "OCCURRENCE_VIOLATION";
const OPTIONAL_D = '<xs:element name="d" minOccurs="0"/>';

const element = (name: string, content: string): string =>
  `<xs:element name="${name}"><xs:complexType><xs:sequence>${content}</xs:sequence></xs:complexType></xs:element>`;
const groupRef = (occurrence = ""): string => `<xs:group ref="G" ${occurrence}/>`;

const codes = (xml: string, group: string, content: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
    <xs:group name="G"><xs:sequence>${group}</xs:sequence></xs:group>${element("r", content)}</xs:schema>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("the occurrence of an element in a group", () => {
  it.each([
    ["", 'minOccurs="0"', "<r/>", []],
    ["", "", "<r><c/></r>", []],
    ["", 'maxOccurs="2"', "<r><c/><c/><d/></r>", []],
    ["", 'maxOccurs="2"', "<r><c/><c/><c/></r>", [OCCURRENCE]],
    ["", 'maxOccurs="unbounded"', "<r><c/><c/><d/></r>", []],
    ["", "", "<r/>", [REQUIRED]],
    ["", 'minOccurs="2" maxOccurs="2"', "<r><c/></r>", [REQUIRED, OCCURRENCE]],
    ['minOccurs="0"', "", "<r/>", []],
    ['minOccurs="0"', "", "<r><c/><c/></r>", [OCCURRENCE]],
    ['maxOccurs="2"', 'maxOccurs="2"', "<r><c/><c/><c/><c/></r>", []],
    ['maxOccurs="2"', 'maxOccurs="2"', "<r><c/><c/><c/><c/><c/></r>", [OCCURRENCE]],
    ['maxOccurs="unbounded"', "", "<r><c/><c/><c/></r>", []],
    ['minOccurs="0" maxOccurs="0"', 'maxOccurs="unbounded"', "<r><c/></r>", [OCCURRENCE]],
  ])("reference '%s', element '%s': %s gives %j", (reference, occurrence, xml, expected) => {
    const group = `<xs:element name="c" ${occurrence}/>${OPTIONAL_D}`;
    expect(codes(xml, group, groupRef(reference))).toEqual(expected);
  });

  it.each([
    ["<r><x/><y><c/></y></r>", []],
    ["<r><x/><y/></r>", [REQUIRED]],
    ["<r><x><c/><c/></x><y><c/></y></r>", []],
    ["<r><x/><y><c/><c/></y></r>", [OCCURRENCE]],
  ])("keeps two references to one group apart: %s gives %j", (xml, expected) => {
    const content =
      element("x", groupRef('minOccurs="0" maxOccurs="2"')) + element("y", groupRef());
    expect(codes(xml, `<xs:element name="c"/>${OPTIONAL_D}`, content)).toEqual(expected);
  });

  it("does not make the alternatives of a choice optional", () => {
    const group = '<xs:choice><xs:element name="c"/><xs:element name="d"/></xs:choice>';
    expect(codes("<r/>", group, groupRef())).toEqual([REQUIRED, REQUIRED]);
    expect(codes("<r/>", group, groupRef('minOccurs="0"'))).toEqual([]);
    expect(codes("<r><c/><c/><d/></r>", group, groupRef('maxOccurs="unbounded"'))).toEqual([]);
  });
});
