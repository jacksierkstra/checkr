import { Checkr } from "@lib/core/main";

const MISSING = "MISSING_REQUIRED_ELEMENT";
const UNEXPECTED = "UNEXPECTED_ELEMENT";
const ORDER = "SEQUENCE_VIOLATION";
const OPTIONAL = 'minOccurs="0"';
const TWICE = 'maxOccurs="2"';
const EXACTLY_TWO = 'minOccurs="2" maxOccurs="2"';
const C_D = '<xs:element name="c"/><xs:element name="d"/>';
const X = '<xs:element name="x"/>';

const sequence = (content: string, occurrence = ""): string =>
  `<xs:sequence ${occurrence}>${content}</xs:sequence>`;
const choice = (content: string): string => `<xs:choice>${content}</xs:choice>`;
const ref = (occurrence = "", name = "G"): string => `<xs:group ref="${name}" ${occurrence}/>`;
const group = (content: string, name = "G"): string =>
  `<xs:group name="${name}">${content}</xs:group>`;
const type = (content: string): string => `<xs:complexType>${content}</xs:complexType>`;
const restriction = (content: string): string =>
  type(
    `<xs:complexContent><xs:restriction base="Base">${content}</xs:restriction></xs:complexContent>`,
  );

/** `children` lists the names of the child elements of the root. */
const codes = (children: string, rootType: string, globals: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${globals}
    <xs:element name="r">${rootType}</xs:element></xs:schema>`;
  const xml = `<r>${children.replace(/\w+/g, "<$&/>")}</r>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("a group reference with its own occurrence", () => {
  it.each([
    [TWICE, "c d c d", []],
    [TWICE, "c c d d", [ORDER]],
    [TWICE, "c d c", [MISSING]],
    [TWICE, "", [MISSING, MISSING]],
    [OPTIONAL, "c", [MISSING]],
    [OPTIONAL, "d", [MISSING]],
    [OPTIONAL, "", []],
    [OPTIONAL, "c d", []],
    [EXACTLY_TWO, "c d", [MISSING, MISSING]],
    ['minOccurs="0" maxOccurs="0"', "c d", [UNEXPECTED, UNEXPECTED]],
  ])("%s: '%s' gives %j, as the sequence does inline", (occurrence, children, expected) => {
    const base = (content: string): string =>
      `<xs:complexType name="Base">${content}</xs:complexType>`;
    const inline = sequence(sequence(C_D, occurrence));
    const referenced = sequence(ref(occurrence));
    const groups = group(sequence(C_D));
    const inGroup = groups + group(sequence(ref(occurrence)), "H");

    expect(codes(children, type(inline), "")).toEqual(expected);
    expect(codes(children, type(referenced), groups)).toEqual(expected);
    expect(codes(children, type(ref(occurrence)), groups)).toEqual(expected);
    expect(codes(children, type(ref("", "H")), inGroup)).toEqual(expected);
    expect(codes(children, restriction(inline), base(inline))).toEqual(expected);
    expect(codes(children, restriction(referenced), groups + base(referenced))).toEqual(expected);
  });

  it("drops an optional group of the base that a restriction leaves out", () => {
    const base = `<xs:complexType name="Base">${sequence(X + ref(OPTIONAL))}</xs:complexType>`;
    const globals = group(sequence(C_D)) + base;
    expect(codes("x", restriction(sequence(X)), globals)).toEqual([]);
    expect(codes("x c d", restriction(sequence(X)), globals)).toEqual([
      "UNEXPECTED_ELEMENT",
      "UNEXPECTED_ELEMENT",
    ]);
  });

  it("repeats the choice of a group along with its elements", () => {
    const groups = group(sequence(X + choice(C_D)));
    expect(codes("x c x d", type(ref(TWICE)), groups)).toEqual([]);
    expect(codes("", type(ref(OPTIONAL)), groups)).toEqual([]);
    expect(codes("x c d", type(ref()), groups)).toEqual(["CHOICE_VIOLATION"]);
  });

  it("does not put the elements of an xs:all in order", () => {
    const groups = group(`<xs:all>${C_D}</xs:all>`);
    expect(codes("d c", type(ref(OPTIONAL)), groups)).toEqual([]);
    expect(codes("", type(ref(OPTIONAL)), groups)).toEqual([]);
  });

  it("keeps its elements an alternative of a surrounding choice", () => {
    const y = '<xs:element name="y"/>';
    const nested = type(choice(X + sequence(y + ref(OPTIONAL))));
    const inGroup = type(choice(X + ref("", "H")));
    const groups = group(sequence(C_D)) + group(sequence(y + ref(OPTIONAL)), "H");
    for (const rootType of [nested, inGroup]) {
      expect(codes("x", rootType, groups)).toEqual([]);
      expect(codes("y c d", rootType, groups)).toEqual([]);
      expect(codes("x c d", rootType, groups)).toEqual(["CHOICE_VIOLATION"]);
    }
  });
});
