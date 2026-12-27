import { Checkr } from "@lib/core/main";

const GLOBALS = `
  <xs:element name="e" type="xs:int"/>
  <xs:attribute name="g" type="xs:int"/>
  <xs:attribute name="f" type="xs:int" fixed="7"/>
  <xs:complexType name="Any"><xs:sequence><xs:element ref="p:e" minOccurs="0"/></xs:sequence>
    <xs:attribute ref="p:g"/><xs:attribute ref="p:f"/></xs:complexType>`;

const inline = (content: string) =>
  `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;
const named = (content: string) =>
  `<xs:complexType name="T">${content}</xs:complexType><xs:element name="r" type="p:T"/>`;
const restricted = (content: string) =>
  `<xs:complexContent><xs:restriction base="p:Any">${content}</xs:restriction></xs:complexContent>`;

const sequence = (content: string) => `<xs:sequence>${content}</xs:sequence>`;
const REF_E = '<xs:element ref="p:e"/>';
const REF_G = '<xs:attribute ref="p:g"/>';
const REF_G_FIXED = '<xs:attribute ref="p:g" fixed="12"/>';

const FORMS = ["", 'elementFormDefault="qualified" attributeFormDefault="qualified"'];

const codes = (xml: string, body: string, forms = "") =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:p="urn:p" targetNamespace="urn:p" ${forms}>
        ${GLOBALS}${body}</xs:schema>`,
    )
    .errors.map((error) => error.code);

/** A document with the target namespace bound to `p`. */
const doc = (attributes: string, content = "") =>
  `<p:r xmlns:p="urn:p" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ${attributes}>${content}</p:r>`;

describe.each(FORMS)(
  "what a ref names is in the target namespace, with form defaults '%s'",
  (forms) => {
    it.each([
      ["in place", inline(sequence(REF_E))],
      ["in a named type", named(sequence(REF_E))],
      ["in a restriction", inline(restricted(sequence(REF_E)))],
      ["in a restriction in a named type", named(restricted(sequence(REF_E)))],
      [
        "in a group",
        `<xs:group name="G">${sequence(REF_E)}</xs:group>${inline('<xs:group ref="p:G"/>')}`,
      ],
    ])("an element %s", (_place, body) => {
      expect(codes(doc("", "<p:e>1</p:e>"), body, forms)).toEqual([]);
      expect(codes(doc("", "<p:e>x</p:e>"), body, forms)).toEqual(["TYPE_MISMATCH"]);
      expect(codes(doc("", "<e>1</e>"), body, forms).sort()).toEqual([
        "MISSING_REQUIRED_ELEMENT",
        "UNEXPECTED_ELEMENT",
      ]);
    });

    it("an element in a choice", () => {
      const body = inline(`<xs:choice>${REF_E}<xs:element name="o" type="xs:int"/></xs:choice>`);
      expect(codes(doc("", "<p:e>1</p:e>"), body, forms)).toEqual([]);
      expect(codes(doc("", "<e>1</e>"), body, forms)).not.toEqual([]);
    });

    it.each([
      ["in place", inline],
      ["in a named type", named],
      ["in a restriction", (content: string) => inline(restricted(content))],
      [
        "in an attribute group",
        (content: string) =>
          `<xs:attributeGroup name="G">${content}</xs:attributeGroup>${inline('<xs:attributeGroup ref="p:G"/>')}`,
      ],
    ])("an attribute %s", (_place, declare) => {
      expect(codes(doc('p:g="1"'), declare(REF_G), forms)).toEqual([]);
      expect(codes(doc('p:g="x"'), declare(REF_G), forms)).toEqual(["ATTRIBUTE_INVALID"]);
      expect(codes(doc('g="1"'), declare(REF_G), forms)).toEqual(["ATTRIBUTE_INVALID"]);
      expect(codes(doc('p:g="12"'), declare(REF_G_FIXED), forms)).toEqual([]);
      expect(codes(doc('p:g="1"'), declare(REF_G_FIXED), forms)).toEqual(["ATTRIBUTE_INVALID"]);
    });

    it("an element and an attribute in the type that xsi:type names", () => {
      const body = `
      <xs:complexType name="T"><xs:complexContent><xs:restriction base="xs:anyType">
        ${sequence(REF_E)}${REF_G}</xs:restriction></xs:complexContent></xs:complexType>
      <xs:element name="r"/>`;
      const typed = 'xsi:type="p:T"';
      expect(codes(doc(`${typed} p:g="1"`, "<p:e>1</p:e>"), body, forms)).toEqual([]);
      expect(codes(doc(`${typed} g="1"`, "<p:e>1</p:e>"), body, forms)).toEqual([
        "ATTRIBUTE_INVALID",
      ]);
    });

    it("an element that contains itself in a derived type", () => {
      const body = `
      <xs:complexType name="B">${sequence('<xs:element ref="p:r" minOccurs="0"/>')}</xs:complexType>
      ${inline('<xs:complexContent><xs:extension base="p:B"/></xs:complexContent>')}`;
      expect(codes(doc("", "<p:r><p:r><p:r/></p:r></p:r>"), body, forms)).toEqual([]);
      expect(codes(doc("", "<r/>"), body, forms)).toEqual(["UNEXPECTED_ELEMENT"]);
    });
  },
);

describe("a fixed value next to an attribute ref", () => {
  const F = (fixed: string) => inline(`<xs:attribute ref="p:f" ${fixed}/>`);

  it("wins over that of the global attribute, which applies without it", () => {
    expect(codes(doc('p:f="12"'), F('fixed="12"'))).toEqual([]);
    expect(codes(doc('p:f="7"'), F('fixed="12"'))).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codes(doc('p:f="7"'), F(""))).toEqual([]);
    expect(codes(doc('p:f="12"'), F(""))).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it.each([
    ['<r g="12"/>', []],
    ['<r g="1"/>', ["ATTRIBUTE_INVALID"]],
  ])("applies without a target namespace: %s", (xml, expected) => {
    const schema = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:attribute name="g" type="xs:int"/>${inline('<xs:attribute ref="g" fixed="12"/>')}</xs:schema>`;
    expect(new Checkr().validate(xml, schema).errors.map((error) => error.code)).toEqual(expected);
  });
});
