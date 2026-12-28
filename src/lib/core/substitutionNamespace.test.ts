import { Checkr } from "@lib/core/main";

/** The errors of a document with these children. `m` is a boolean member of the group of `h`. */
const codes = (children: string, content: string, block = "") =>
  new Checkr()
    .validate(
      `<p:r xmlns:p="urn:p" xmlns:q="urn:q">${children}</p:r>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:p="urn:p" targetNamespace="urn:p" xmlns="urn:p">
        <xs:element name="h" type="xs:anySimpleType" ${block}/>
        <xs:element name="m" type="xs:boolean" substitutionGroup="h"/>
        <xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>
      </xs:schema>`,
    )
    .errors.map((error) => error.code)
    .sort();

const HEAD = '<xs:element ref="h"/>';
const HEAD_AND_LOCAL =
  '<xs:element ref="h" minOccurs="0"/><xs:element name="m" type="xs:int" minOccurs="0"/>';

const sequence = (content: string) => `<xs:sequence>${content}</xs:sequence>`;
const choice = (content: string) => `<xs:choice>${content}</xs:choice>`;

describe("the namespace of a substitution group member", () => {
  it("accepts a member in the target namespace, and checks its value", () => {
    expect(codes("<p:m>true</p:m>", sequence(HEAD))).toEqual([]);
    expect(codes("<p:m>12</p:m>", sequence(HEAD))).toEqual(["TYPE_MISMATCH"]);
  });

  it.each(["<m>true</m>", "<q:m>true</q:m>"])("rejects %s, in another namespace", (child) => {
    expect(codes(child, sequence(HEAD))).toEqual([
      "MISSING_REQUIRED_ELEMENT",
      "UNEXPECTED_ELEMENT",
    ]);
    expect(codes(child, choice(HEAD))).toEqual(["CHOICE_VIOLATION", "UNEXPECTED_ELEMENT"]);
  });

  it("tells a member from a local element with the same name", () => {
    expect(codes("<m>12</m>", sequence(HEAD_AND_LOCAL))).toEqual([]);
    expect(codes("<m>true</m>", sequence(HEAD_AND_LOCAL))).toEqual(["TYPE_MISMATCH"]);
    expect(codes("<p:m>true</p:m>", sequence(HEAD_AND_LOCAL))).toEqual([]);
    expect(codes("<p:m>12</p:m>", sequence(HEAD_AND_LOCAL))).toEqual(["TYPE_MISMATCH"]);
  });

  it("counts a member as an alternative of a choice", () => {
    expect(codes("<p:m>true</p:m>", choice(HEAD))).toEqual([]);
    expect(codes("<p:m>true</p:m><p:h>x</p:h>", choice(HEAD))).toEqual(["CHOICE_VIOLATION"]);
  });

  it("accepts a member that names its head with a prefix", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:p="urn:p" targetNamespace="urn:p">
      <xs:element name="h" type="xs:anySimpleType"/>
      <xs:element name="m" type="xs:boolean" substitutionGroup="p:h"/>
      <xs:element name="r"><xs:complexType>${sequence('<xs:element ref="p:h"/>')}</xs:complexType></xs:element>
    </xs:schema>`;
    const errors = (value: string) =>
      new Checkr()
        .validate(`<p:r xmlns:p="urn:p"><p:m>${value}</p:m></p:r>`, xsd)
        .errors.map((error) => error.code);
    expect(errors("true")).toEqual([]);
    expect(errors("12")).toEqual(["TYPE_MISMATCH"]);
  });

  it.each([sequence(HEAD), choice(HEAD)])("reports a blocked member in %s", (content) => {
    const block = 'block="substitution"';
    expect(codes("<p:m>true</p:m>", content, block)).toEqual(["DERIVATION_BLOCKED"]);
    expect(codes("<m>true</m>", content, block)).not.toContain("DERIVATION_BLOCKED");
  });
});
