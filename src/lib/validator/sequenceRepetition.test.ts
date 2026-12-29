import { Checkr } from "@lib/core/main";

const MISSING = "MISSING_REQUIRED_ELEMENT";
const OCCURRENCE = "OCCURRENCE_VIOLATION";
const UNEXPECTED = "UNEXPECTED_ELEMENT";
const ORDER = "SEQUENCE_VIOLATION";
const OPTIONAL = 'minOccurs="0"';
const TWICE = 'maxOccurs="2"';
const EXACTLY_TWO = 'minOccurs="2" maxOccurs="2"';
const MANY = 'minOccurs="0" maxOccurs="unbounded"';

const el = (name: string, attributes = ""): string => `<xs:element name="${name}" ${attributes}/>`;
const sequence = (occurrence: string, content: string): string =>
  `<xs:sequence ${occurrence}>${content}</xs:sequence>`;
const C_D = el("c") + el("d");

/** `children` lists the names of the child elements of the root. */
const codes = (children: string, content: string, globals = ""): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${globals}
    <xs:element name="r"><xs:complexType><xs:sequence>${content}</xs:sequence></xs:complexType>
    </xs:element></xs:schema>`;
  const xml = `<r>${children.replace(/\w+/g, "<$&/>")}</r>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("a sequence with its own occurrence", () => {
  it.each([
    [TWICE, "c d", []],
    [TWICE, "c d c d", []],
    [TWICE, "", [MISSING, MISSING]],
    [TWICE, "c d c d c d", [OCCURRENCE, OCCURRENCE]],
    [TWICE, "c c d d", [ORDER]],
    [TWICE, "c d c", [MISSING]],
    [MANY, "c d c d c d", []],
    [MANY, "c d d c", [ORDER]],
    [OPTIONAL, "", []],
    [OPTIONAL, "c d", []],
    [OPTIONAL, "c", [MISSING]],
    [OPTIONAL, "d", [MISSING]],
    [OPTIONAL, "d c", [ORDER]],
    [OPTIONAL, "c d c d", [OCCURRENCE, OCCURRENCE]],
    [EXACTLY_TWO, "c d", [MISSING, MISSING]],
    [EXACTLY_TWO, "c d c d", []],
    ['minOccurs="0" maxOccurs="0"', "c d", [UNEXPECTED, UNEXPECTED]],
  ])("%s with required c and d: '%s' gives %j", (occurrence, children, expected) => {
    expect(codes(children, sequence(occurrence, C_D))).toEqual(expected);
  });

  it.each([
    [TWICE, el("c", OPTIONAL) + el("d"), "d c d", []],
    [OPTIONAL, el("c", OPTIONAL) + el("d"), "d c", [ORDER]],
    [TWICE, el("c", OPTIONAL) + el("d"), "c d c", [MISSING]],
    [EXACTLY_TWO, el("c", OPTIONAL) + el("d", OPTIONAL), "", []],
    [TWICE, el("c", TWICE) + el("d"), "c c d c d", []],
    [TWICE, el("c", TWICE) + el("d"), "c c c d", [MISSING]],
    [MANY, el("c") + el("d", MANY), "c d d c c d", []],
    [EXACTLY_TWO, el("c", 'maxOccurs="unbounded"'), "c c", []],
    [EXACTLY_TWO, el("c", 'maxOccurs="unbounded"'), "c", [MISSING]],
    [MANY, el("c", 'minOccurs="2" maxOccurs="3"'), "c c c c", []],
    [MANY, el("c") + el("d") + el("c"), "c d c c d c", []],
    [MANY, el("c") + el("d") + el("c"), "c d", [MISSING]],
  ])("%s of %s: '%s' gives %j", (occurrence, content, children, expected) => {
    expect(codes(children, sequence(occurrence, content))).toEqual(expected);
  });

  it("leaves a child that can belong to a neighbour to that neighbour", () => {
    expect(codes("c", el("c") + sequence(OPTIONAL, C_D))).toEqual([]);
    const two = sequence(OPTIONAL, el("a") + el("c")) + sequence(OPTIONAL, el("b") + el("c"));
    expect(codes("a c", two)).toEqual([]);
    expect(codes("a c b c", two)).toEqual([]);
    expect(codes("a", two)).toEqual([MISSING]);
    expect(
      codes("x c", `${el("x")}<xs:any processContents="lax"/>${sequence(OPTIONAL, C_D)}`),
    ).toEqual([]);
  });

  it("stays fast when many children fit in many repetitions", () => {
    const content = sequence('maxOccurs="100000"', el("c", 'maxOccurs="unbounded"'));
    expect(codes("c ".repeat(5000), content)).toEqual([]);
  });

  it("still checks the value of each element", () => {
    const content = sequence(TWICE, el("c", 'type="xs:int"') + el("d"));
    expect(codes("c d c d", content)).toEqual(["TYPE_MISMATCH", "TYPE_MISMATCH"]);
  });

  it("accepts a member of the substitution group of an element", () => {
    const globals = el("head", 'type="xs:string"') + el("sub", 'substitutionGroup="head"');
    const content = sequence(TWICE, `<xs:element ref="head"/>${el("d")}`);
    expect(codes("sub d head d", content, globals)).toEqual([]);
    expect(codes("sub d d", content, globals)).toEqual([MISSING]);
  });

  it("checks each repetition of a sequence inside a referenced group", () => {
    const group = `<xs:group name="G">${sequence("", sequence(TWICE, C_D))}</xs:group>`;
    const content = `<xs:group ref="G" ${OPTIONAL}/>`;
    expect(codes("", content, group)).toEqual([]);
    expect(codes("c d c d", content, group)).toEqual([]);
    expect(codes("c", content, group)).toEqual([MISSING]);
  });
});
