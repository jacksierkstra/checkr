import { Checkr } from "@lib/core/main";

const UNEXPECTED = "UNEXPECTED_ELEMENT";
const MISMATCH = "TYPE_MISMATCH";

/** The errors of a document with these children. `g` is a global xs:int in the target namespace, urn:t. */
const codes = (children: string, content: string, globals = "") =>
  new Checkr()
    .validate(
      `<t:r xmlns:t="urn:t" xmlns:a="urn:a" xmlns:b="urn:b" xmlns:c="urn:c">${children}</t:r>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns="urn:t" targetNamespace="urn:t">
        ${globals}<xs:element name="g" type="xs:int"/>
        <xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>
      </xs:schema>`,
    )
    .errors.map((error) => error.code);

const any = (attributes = "") => `<xs:any ${attributes} minOccurs="0" maxOccurs="unbounded"/>`;
const sequence = (content: string, occurrence = "") =>
  `<xs:sequence ${occurrence}>${content}</xs:sequence>`;
const group = (content: string) => `<xs:group name="G">${sequence(content)}</xs:group>`;

describe("an xs:any", () => {
  describe.each([
    ["a sequence", (content: string) => [sequence(content)]],
    ["a repeated sequence", (content: string) => [sequence(content, 'maxOccurs="2"')]],
    ["a choice", (content: string) => [`<xs:choice minOccurs="0">${content}</xs:choice>`]],
    ["a group", (content: string) => ['<xs:group ref="G"/>', group(content)]],
  ])("in %s", (_, wrap) => {
    it.each([
      ['namespace="urn:a"', "<a:x/>", []],
      ['namespace="urn:a"', "<c:x/>", [UNEXPECTED]],
      ['namespace="urn:a"', "<x/>", [UNEXPECTED]],
      ['namespace="urn:a urn:b"', "<a:x/><b:x/>", []],
      ['namespace="urn:a urn:b"', "<c:x/>", [UNEXPECTED]],
      ['namespace="##targetNamespace"', "<t:g>1</t:g>", []],
      ['namespace="##targetNamespace"', "<a:x/>", [UNEXPECTED]],
      ['namespace="##local" processContents="lax"', "<x/>", []],
      ['namespace="##local" processContents="lax"', "<t:g>1</t:g>", [UNEXPECTED]],
      ['namespace="##local urn:a" processContents="lax"', "<x/><a:x/>", []],
      ['namespace="##other"', "<a:x/>", []],
      ['namespace="##other"', "<t:g>1</t:g>", [UNEXPECTED]],
      ['namespace="##other"', "<x/>", [UNEXPECTED]],
      ['processContents="strict"', "<t:z/>", [UNEXPECTED]],
      ['processContents="strict"', "<t:g>1</t:g>", []],
      ['processContents="strict"', "<t:g>x</t:g>", [MISMATCH]],
      ['processContents="lax"', "<t:z/>", []],
      ['processContents="lax"', "<t:g>x</t:g>", [MISMATCH]],
      ['processContents="skip"', "<t:z/><t:g>x</t:g><a:x/>", []],
      ["", "<t:g>x</t:g>", [MISMATCH]],
      ["", "<t:z/>", [UNEXPECTED]],
    ])("with '%s': %s gives %j", (attributes, children, expected) => {
      const [content, globals] = wrap(any(attributes));
      expect(codes(children, content, globals)).toEqual(expected);
    });
  });

  it("does not apply to a child that the type declares", () => {
    const content = sequence(`<xs:element name="d" type="xs:string"/>${any('namespace="urn:a"')}`);
    expect(codes("<d>x</d><a:x/>", content)).toEqual([]);
  });

  it("accepts a child when one of several accepts it", () => {
    const content = sequence(
      any('namespace="urn:a"') + any('namespace="##targetNamespace" processContents="skip"'),
    );
    expect(codes("<a:x/><t:z/>", content)).toEqual([]);
    expect(codes("<c:x/>", content)).toEqual([UNEXPECTED]);
  });

  it("adds to that of the base in an extension, and replaces it in a restriction", () => {
    const base = (namespaces: string) =>
      `<xs:complexType name="B">${sequence(any(`namespace="${namespaces}"`))}</xs:complexType>`;
    const derived = (derivation: string) =>
      `<xs:complexContent><xs:${derivation} base="B">${sequence(any('namespace="urn:b"'))}</xs:${derivation}></xs:complexContent>`;
    expect(codes("<a:x/><b:x/>", derived("extension"), base("urn:a"))).toEqual([]);
    expect(codes("<c:x/>", derived("extension"), base("urn:a"))).toEqual([UNEXPECTED]);
    expect(codes("<b:x/>", derived("restriction"), base("urn:a urn:b"))).toEqual([]);
    expect(codes("<a:x/>", derived("restriction"), base("urn:a urn:b"))).toEqual([UNEXPECTED]);
  });

  it("validates an undeclared child against its xsi:type", () => {
    const child = (value: string) =>
      `<t:z xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xs="http://www.w3.org/2001/XMLSchema" xsi:type="xs:int">${value}</t:z>`;
    expect(codes(child("1"), sequence(any()))).toEqual([]);
    expect(codes(child("x"), sequence(any()))).toEqual([MISMATCH]);
  });
});
