import { Checkr } from "@lib/core/main";

describe("text next to elements", () => {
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

  const child = '<xs:sequence><xs:element name="a"/></xs:sequence>';
  const withMixed = (mixed: string) =>
    `<xs:element name="r"><xs:complexType mixed="${mixed}">${child}</xs:complexType></xs:element>`;

  it("follows the mixed attribute, also of a named type", () => {
    const named = withMixed("true").replace(
      /<xs:element.*?(<xs:complexType)(.*)<\/xs:element>/s,
      '$1 name="M"$2',
    );
    expect(codes("<r>x<a/></r>", withMixed("true"))).toEqual([]);
    expect(codes("<r>x<a/></r>", `${named}<xs:element name="r" type="M"/>`)).toEqual([]);
    expect(codes("<r>x<a/></r>", withMixed("false"))).toEqual(["TYPE_MISMATCH"]);
    expect(codes("<r>\n  <a/>\n</r>", withMixed("false"))).toEqual([]);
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
