import { Checkr } from "@lib/core/main";

const MISSING = "MISSING_REQUIRED_ELEMENT";
const OPTIONAL = 'minOccurs="0"';
const MEMBERS = '<xs:element name="a"/><xs:element name="b"/><xs:element name="o" minOccurs="0"/>';
const REFS = '<xs:element ref="a"/><xs:element ref="b"/><xs:element ref="o" minOccurs="0"/>';

const all = (occurrence = "", members = MEMBERS): string =>
  `<xs:all ${occurrence}>${members}</xs:all>`;
const type = (content: string, name = ""): string =>
  `<xs:complexType ${name}>${content}</xs:complexType>`;
const ref = (occurrence = ""): string => `<xs:group ref="G" ${occurrence}/>`;
const GROUP = `<xs:group name="G">${all()}</xs:group>`;
const BASE = type(all(OPTIONAL), 'name="Base"');
const derived = (method: string, content: string): string =>
  type(
    `<xs:complexContent><xs:${method} base="Base">${content}</xs:${method}></xs:complexContent>`,
  );

/** `children` lists the names of the child elements of the root. */
const codes = (children: string, rootType: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${GROUP}${BASE}
    <xs:element name="r">${rootType}</xs:element>
    <xs:element name="a"/><xs:element name="b"/><xs:element name="o"/></xs:schema>`;
  const xml = `<r>${children.replace(/\w+/g, "<$&/>")}</r>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("an optional xs:all", () => {
  describe.each([
    ["in place", type(all(OPTIONAL))],
    ["through a group reference", type(ref(OPTIONAL))],
    ["in the base of an extension", derived("extension", "")],
    ["in a restriction", derived("restriction", all(OPTIONAL))],
  ])("%s", (_, rootType) => {
    it.each([
      ["", []],
      ["a", [MISSING]],
      ["o", [MISSING, MISSING]],
      ["b a", []],
      ["o b a", []],
      ["a b a", ["OCCURRENCE_VIOLATION", "OCCURRENCE_VIOLATION"]],
    ])("'%s' gives %j", (children, expected) => {
      expect(codes(children, rootType)).toEqual(expected);
    });
  });

  it("is a unit when its elements are references", () => {
    const rootType = type(all(OPTIONAL, REFS));
    expect(codes("", rootType)).toEqual([]);
    expect(codes("a", rootType)).toEqual([MISSING]);
    expect(codes("a b", rootType)).toEqual([]);
  });

  it.each([
    ["in place", type(all())],
    ["through a group reference", type(ref())],
  ])("stays required without minOccurs, %s", (_, rootType) => {
    expect(codes("", rootType)).toEqual([MISSING, MISSING]);
    expect(codes("a", rootType)).toEqual([MISSING]);
    expect(codes("b a", rootType)).toEqual([]);
  });
});
