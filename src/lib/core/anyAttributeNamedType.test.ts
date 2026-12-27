import { Checkr } from "@lib/core/main";

const A = '<xs:attribute name="a" type="xs:string"/>';
const ANY = '<xs:anyAttribute processContents="lax"/>';
const LOCAL_ONLY = '<xs:anyAttribute namespace="##local" processContents="lax"/>';

const derived = (kind: "extension" | "restriction", base: string, attributes: string) =>
  `<xs:complexContent><xs:${kind} base="${base}">${attributes}</xs:${kind}></xs:complexContent>`;
const extension = (base: string, attributes: string) => derived("extension", base, attributes);
const restriction = (base: string, attributes: string) => derived("restriction", base, attributes);

const inPlace = (content: string) =>
  `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;
const named = (content: string) =>
  `<xs:complexType name="T">${content}</xs:complexType><xs:element name="r" type="T"/>`;
const extended = (content: string) =>
  `<xs:complexType name="T">${content}</xs:complexType>${inPlace(extension("T", ""))}`;

const codes = (xml: string, element: string) =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:complexType name="Plain">${A}</xs:complexType>
        <xs:complexType name="Open">${A}${ANY}</xs:complexType>
        <xs:complexType name="OnlyOpen">${ANY}</xs:complexType>${element}</xs:schema>`,
    )
    .errors.map((error) => error.code);

const UNDECLARED = '<r a="1" u="1"/>';
const FOREIGN = '<r xmlns:p="urn:p" a="1" p:u="1"/>';
const INVALID = ["ATTRIBUTE_INVALID"];

describe.each([
  ["in place", inPlace],
  ["in a named type", named],
  ["in the base of an extension", extended],
])("xs:anyAttribute %s", (_form, declare) => {
  it.each([
    ["accepts an undeclared attribute", A + ANY, UNDECLARED, []],
    ["accepts one that its namespace includes", A + LOCAL_ONLY, UNDECLARED, []],
    ["rejects one that its namespace excludes", A + LOCAL_ONLY, FOREIGN, INVALID],
    ["is inherited by an extension", extension("Open", ""), UNDECLARED, []],
    ["is added by an extension", extension("Plain", ANY), UNDECLARED, []],
    ["is declared again by a restriction", restriction("Open", A + ANY), UNDECLARED, []],
    ["is narrowed by a restriction", restriction("Open", A + LOCAL_ONLY), FOREIGN, INVALID],
    ["is not inherited by a restriction", restriction("Open", A), UNDECLARED, INVALID],
    ["is not inherited without attributes", restriction("OnlyOpen", ""), '<r u="1"/>', INVALID],
  ])("%s", (_case, content, xml, expected) => {
    expect(codes(xml, declare(content))).toEqual(expected);
  });
});
