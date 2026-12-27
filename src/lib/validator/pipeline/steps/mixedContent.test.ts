import { validateMixedContent } from "@lib/validator/pipeline/steps/mixedContent";
import { XSDElement } from "@lib/types/xsd";
import { Checkr } from "@lib/core/main";

const parser = new DOMParser();

function parse(xml: string): Element {
  return parser.parseFromString(xml, "application/xml").documentElement!;
}

const baseSchema: XSDElement = { name: "root", complexContent: true };

describe("validateMixedContent", () => {
  it("returns no error when element has only child elements (mixed not declared)", () => {
    const node = parse("<root><child>hello</child></root>");
    expect(validateMixedContent(node, baseSchema)).toEqual([]);
  });

  it("returns no error when element has only text content (no child elements)", () => {
    const node = parse("<root>some text</root>");
    expect(validateMixedContent(node, baseSchema)).toEqual([]);
  });

  it("returns no error when element has only whitespace text alongside child elements", () => {
    const node = parse("<root>\n  <child/>\n</root>");
    expect(validateMixedContent(node, baseSchema)).toEqual([]);
  });

  it("returns TYPE_MISMATCH when non-whitespace text coexists with child elements and mixed is not set", () => {
    const node = parse("<root>text<child/>more</root>");
    const errors = validateMixedContent(node, baseSchema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
    expect(errors[0].element).toBe("root");
  });

  it("returns no error when mixed=true and text coexists with children", () => {
    const schema: XSDElement = { ...baseSchema, mixed: true };
    const node = parse("<root>text<child/>more</root>");
    expect(validateMixedContent(node, schema)).toEqual([]);
  });

  it("returns TYPE_MISMATCH when mixed is explicitly false and text coexists with children", () => {
    const schema: XSDElement = { ...baseSchema, mixed: false };
    const node = parse("<root>hello<child/></root>");
    const errors = validateMixedContent(node, schema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
  });
});

describe("mixed content through Checkr.validate", () => {
  const XSD = "http://www.w3.org/2001/XMLSchema";
  const codes = (xml: string, declarations: string) =>
    new Checkr()
      .validate(xml, `<xs:schema xmlns:xs="${XSD}">${declarations}</xs:schema>`)
      .errors.map((error) => error.code);
  const complexType = (content: string) =>
    `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;
  const nested = (declaration: string) => complexType(`<xs:sequence>${declaration}</xs:sequence>`);
  const NAMED = '<xs:complexType name="T"><xs:attribute name="a"/></xs:complexType>';
  const ANY_TYPE = '<xs:element name="r" type="xs:anyType"/>';
  const xsi = (type: string) =>
    `<r xmlns:xs="${XSD}" xmlns:xsi="${XSD}-instance" xsi:type="${type}">x<a/></r>`;

  it.each([
    ["no type", "<r>x<a/>y</r>", '<xs:element name="r"/>'],
    ["xs:anyType", "<r>x<a/>y</r>", ANY_TYPE],
    ["no type, nested", "<r><k>x<a/></k></r>", nested('<xs:element name="k"/>')],
    ["xsi:type xs:anyType", xsi("xs:anyType"), ANY_TYPE],
  ])("accepts text next to elements for %s", (_case, xml, declarations) => {
    expect(codes(xml, declarations)).toEqual([]);
  });

  it.each([
    ["a complex type", "<r>x<a/></r>", nested('<xs:element name="a"/>')],
    ["only attributes", "<r>x<a/></r>", complexType('<xs:attribute name="b"/>')],
    ["no content", "<r>x<a/></r>", complexType("")],
    ["a named type", "<r>x<a/></r>", `${NAMED}<xs:element name="r" type="T"/>`],
    ["xsi:type of a complex type", xsi("T"), NAMED + ANY_TYPE],
  ])("rejects text next to elements for %s", (_case, xml, declarations) => {
    expect(codes(xml, declarations)).toContain("TYPE_MISMATCH");
  });
});
