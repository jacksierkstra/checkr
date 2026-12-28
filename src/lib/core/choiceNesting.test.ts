import { Checkr } from "@lib/core/main";

const CHOICE = "CHOICE_VIOLATION";
const TWICE = 'maxOccurs="2"';
const el = (name: string, attributes = ""): string => `<xs:element name="${name}" ${attributes}/>`;
const sequence = (content: string, occurrence = ""): string =>
  `<xs:sequence ${occurrence}>${content}</xs:sequence>`;
const choice = (content: string, occurrence = ""): string =>
  `<xs:choice ${occurrence}>${content}</xs:choice>`;
const group = (content: string): string => `<xs:group name="G">${content}</xs:group>`;
const REF = '<xs:group ref="G"/>';
const A = el("a");
const C_D = el("c") + el("d");

/** `children` lists the names of the child elements of the root. */
const codes = (children: string, content: string, globals = ""): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${globals}
    <xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element></xs:schema>`;
  const xml = `<r xmlns:o="urn:o">${children.replace(/[\w:]+/g, "<$&/>")}</r>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

describe("a group nested in a choice", () => {
  describe.each([
    [sequence(C_D, TWICE), ["a", "c d", "c d c d"], ["", "a c d", "c", "c c d d", "c d c d c d"]],
    [sequence(C_D, 'minOccurs="0"'), ["", "a", "c d"], ["c", "a c d", "d c"]],
    [sequence(C_D), ["a", "c d"], ["", "c", "d", "a c d"]],
    [sequence(el("c", TWICE) + el("d")), ["a", "c d", "c c d"], ["c c", "c c c d", "a d"]],
    [choice(C_D, TWICE), ["a", "c", "c d", "d c", "c c"], ["", "a c", "c d c"]],
    [sequence(el("b") + choice(C_D)), ["a", "b c", "b d"], ["", "a c", "b", "c", "c b", "b c d"]],
    [sequence(choice(C_D) + el("b")), ["a", "c b"], ["b c", "a b"]],
    [choice(el("b") + sequence(C_D, TWICE)), ["a", "b", "c d c d"], ["a b", "b c d"]],
  ])("a or %s", (nested, valid, invalid) => {
    it.each([
      ["inline", choice(A + nested), ""],
      ["through a group reference", choice(A + REF), group(sequence(nested))],
      ["in a group as a whole", REF, group(choice(A + nested))],
      ["in a sequence", sequence(choice(A + nested)), ""],
    ])("gives the right result %s", (_, content, globals) => {
      for (const children of valid)
        expect([children, codes(children, content, globals)]).toEqual([children, []]);
      for (const children of invalid)
        expect([children, codes(children, content, globals)]).toEqual([children, [CHOICE]]);
    });
  });

  it.each([
    ["a c d a", []],
    ["c d c d", []],
    ["", [CHOICE]],
    ["a c", [CHOICE]],
  ])("is one selection of a repeated choice: '%s' gives %j", (children, expected) => {
    const content = choice(A + sequence(C_D), 'maxOccurs="unbounded"');
    expect(codes(children, content)).toEqual(expected);
  });

  it("applies the occurrence of the reference", () => {
    const content = choice(`${A}<xs:group ref="G" ${TWICE}/>`);
    expect(codes("c d c d", content, group(sequence(C_D)))).toEqual([]);
    expect(codes("c d c", content, group(sequence(C_D)))).toEqual([CHOICE]);
    expect(codes("c d", content, group(choice(C_D)))).toEqual([]);
  });

  it("keeps a choice that is nested in a repeated sequence", () => {
    const nested = el("b") + choice(C_D);
    for (const [content, globals] of [
      [sequence(nested, TWICE), ""],
      [`<xs:group ref="G" ${TWICE}/>`, group(sequence(nested))],
    ]) {
      expect(codes("b c b d", content, globals)).toEqual([]);
      expect(codes("b b c d", content, globals)).toEqual(["SEQUENCE_VIOLATION"]);
    }
  });

  it("accepts what an xs:any in it matches", () => {
    const content = choice(
      A +
        sequence(el("c") + choice(`${el("d")}<xs:any namespace="urn:o" processContents="skip"/>`)),
    );
    expect(codes("c d", content)).toEqual([]);
    expect(codes("c o:z", content)).toEqual([]);
    expect(codes("o:z", content)).toEqual([CHOICE]);
  });

  it("still checks the values in a repeated sequence", () => {
    const content = choice(A + sequence(el("c", 'type="xs:int"'), TWICE));
    expect(codes("c c", content)).toEqual(["TYPE_MISMATCH", "TYPE_MISMATCH"]);
  });

  it("stays fast with many children", () => {
    const many = 'maxOccurs="unbounded"';
    const content = choice(
      A + sequence(el("c", many) + el("d", 'minOccurs="0"'), 'maxOccurs="100"'),
    );
    expect(codes("c ".repeat(5000), content)).toEqual([]);
    expect(codes("c d ".repeat(2500), choice(A + sequence(C_D), many))).toEqual([]);
  });
});
