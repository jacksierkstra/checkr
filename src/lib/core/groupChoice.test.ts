import { Checkr } from "@lib/core/main";

const CHOICE = "CHOICE_VIOLATION";
const REQUIRED = "MISSING_REQUIRED_ELEMENT";
const C_OR_D = '<xs:element name="c"/><xs:element name="d"/>';
const ONE = `<xs:choice>${C_OR_D}</xs:choice>`;
const MANY = `<xs:sequence><xs:choice maxOccurs="unbounded">${C_OR_D}</xs:choice></xs:sequence>`;
const SEQUENCE = `<xs:sequence><xs:element name="a"/>${ONE}</xs:sequence>`;
const X = '<xs:element name="x"/>';
const NESTED = `<xs:choice>${X}${ONE}</xs:choice>`;
const SEQUENCE_OR_X = `<xs:choice><xs:sequence>${C_OR_D}</xs:sequence>${X}</xs:choice>`;
const WILDCARD =
  '<xs:sequence><xs:element name="a"/><xs:any processContents="skip"/></xs:sequence>';
const OPTIONAL = `<xs:sequence><xs:sequence minOccurs="0"><xs:element name="c"/></xs:sequence></xs:sequence>`;

const sequence = (content: string): string => `<xs:sequence>${content}</xs:sequence>`;
const choice = (content: string): string => `<xs:choice>${content}</xs:choice>`;
const direct = (content: string): string => content;
const ref = (occurrence = "", name = "G"): string => `<xs:group ref="${name}" ${occurrence}/>`;
const group = (name: string, content: string): string =>
  `<xs:group name="${name}">${content}</xs:group>`;

const codes = (xml: string, content: string, groups = ""): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${groups}
    <xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element></xs:schema>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("a choice in a group", () => {
  describe.each([
    ["the complexType", direct],
    ["a sequence", sequence],
    ["a choice", choice],
  ])("referenced in %s", (_, wrap) => {
    it.each([
      [ONE, "<r><c/></r>", []],
      [ONE, "<r><c/><d/></r>", [CHOICE]],
      [ONE, "<r/>", [CHOICE]],
      [MANY, "<r><c/><c/><d/></r>", []],
      [MANY, "<r/>", [CHOICE]],
      [SEQUENCE, "<r><a/><c/></r>", []],
      [SEQUENCE, "<r><a/></r>", [CHOICE]],
      [NESTED, "<r><x/></r>", []],
      [NESTED, "<r><c/></r>", []],
      [NESTED, "<r><x/><c/></r>", [CHOICE]],
      [SEQUENCE_OR_X, "<r><c/><d/></r>", []],
      [SEQUENCE_OR_X, "<r><d/><c/></r>", [CHOICE]],
      [SEQUENCE_OR_X, "<r><c/><d/><x/></r>", [CHOICE]],
      [SEQUENCE_OR_X, "<r><x/></r>", []],
      [WILDCARD, "<r><a/><z/></r>", []],
      [OPTIONAL, "<r/>", []],
    ])("%s: %s gives %j, as it does inline", (content, xml, expected) => {
      expect(codes(xml, wrap(content))).toEqual(expected);
      expect(codes(xml, wrap(ref()), group("G", content))).toEqual(expected);
      const nested = group("G", sequence(ref("", "H"))) + group("H", content);
      expect(codes(xml, wrap(ref()), nested)).toEqual(expected);
    });
  });

  it.each([
    [sequence(ref('minOccurs="0"')), "<r/>", []],
    [sequence(ref('minOccurs="0"')), "<r><c/><d/></r>", [CHOICE]],
    [sequence(ref('maxOccurs="unbounded"')), "<r><c/><c/><d/></r>", []],
    [sequence(ref('maxOccurs="2"')), "<r><c/><c/><d/></r>", [CHOICE]],
    [`<xs:sequence minOccurs="0">${ref()}</xs:sequence>`, "<r/>", []],
    [`<xs:sequence maxOccurs="2">${ref()}</xs:sequence>`, "<r><d/><c/></r>", []],
    [`<xs:choice maxOccurs="2">${ref()}</xs:choice>`, "<r><c/><d/></r>", []],
    [choice(X + ref()), "<r><c/></r>", []],
    [choice(X + ref()), "<r><x/></r>", []],
    [choice(X + ref()), "<r><x/><c/></r>", [CHOICE]],
  ])("combines occurrences: %s: %s gives %j", (content, xml, expected) => {
    expect(codes(xml, content, group("G", ONE))).toEqual(expected);
  });

  it("keeps the elements of a group in a group required", () => {
    const groups = group("G", sequence(ref("", "H"))) + group("H", SEQUENCE);
    expect(codes("<r><c/></r>", sequence(ref()), groups)).toEqual([REQUIRED]);
  });

  it("takes the elements of a sequence group in a choice as one alternative", () => {
    const content = `<xs:choice minOccurs="0">${X}${ref()}</xs:choice>`;
    const groups = group("G", sequence(C_OR_D));
    expect(codes("<r><c/><d/></r>", content, groups)).toEqual([]);
    expect(codes("<r><c/><d/><c/></r>", content, groups)).toContain(CHOICE);
  });

  it("accepts a group that contains itself through an element with an extension", () => {
    const type = `<xs:complexType><xs:complexContent><xs:extension base="Base"><xs:sequence maxOccurs="2">
      ${ref('minOccurs="0"')}</xs:sequence></xs:extension></xs:complexContent></xs:complexType>`;
    const loop = group(
      "G",
      choice(`<xs:element name="c">${type}</xs:element><xs:element name="d"/>`),
    );
    const groups = `<xs:complexType name="Base"/>${loop}`;
    expect(codes("<r><c><d/></c></r>", sequence(ref()), groups)).toEqual([]);
    expect(codes("<r><q/></r>", sequence(ref()), groups)).toContain("UNEXPECTED_ELEMENT");
  });

  it.each([
    ["directly", group("G", choice(C_OR_D + ref()))],
    ["through another group", group("G", choice(ref("", "H"))) + group("H", choice(ref()))],
  ])("rejects a group that references itself %s", (_, groups) => {
    expect(codes("<r><c/></r>", sequence(ref()), groups)).toContain("SCHEMA_INVALID");
  });
});
