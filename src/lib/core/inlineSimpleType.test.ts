import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const NAMED_TYPES = `
  <xs:simpleType name="Short"><xs:restriction base="xs:string"><xs:maxLength value="4"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="Ints"><xs:list itemType="xs:int"/></xs:simpleType>`;

const schemaErrorCodes = (xml: string, xsd: string): string[] =>
  new Checkr().validate(xml, xsd).errors.map((error) => error.code);
const errorCodes = (xml: string, declarations: string): string[] =>
  schemaErrorCodes(
    xml,
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${NAMED_TYPES}${declarations}</xs:schema>`,
  );

const restrict = (base: string, facets: string): string =>
  `<xs:restriction base="${base}">${facets}</xs:restriction>`;
const element = (type: string, attributes = ""): string =>
  `<xs:element name="c" ${attributes}><xs:simpleType>${type}</xs:simpleType></xs:element>`;
const root = (content: string): string =>
  `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;
const sequence = (content: string): string => `<xs:sequence>${content}</xs:sequence>`;
const derived = (kind: string, content: string, base = ""): string =>
  `<xs:complexType name="Base"><xs:sequence>${base}</xs:sequence></xs:complexType>${root(
    `<xs:complexContent><xs:${kind} base="Base">${content}</xs:${kind}></xs:complexContent>`,
  )}`;

describe("inline xs:simpleType on a nested element", () => {
  const c = element(restrict("xs:string", '<xs:maxLength value="2"/>'));

  it.each([
    ["a sequence", root(sequence(c))],
    ["a choice", root(`<xs:choice>${c}</xs:choice>`)],
    ["an xs:all", root(`<xs:all>${c}</xs:all>`)],
    [
      "a named group",
      `<xs:group name="G">${sequence(c)}</xs:group>${root(sequence('<xs:group ref="G"/>'))}`,
    ],
    [
      "a named complex type",
      `<xs:complexType name="T">${sequence(c)}</xs:complexType><xs:element name="r" type="T"/>`,
    ],
    ["a complexContent extension", derived("extension", sequence(c))],
    ["a choice in an extension", derived("extension", `<xs:choice>${c}</xs:choice>`)],
    [
      "a complexContent restriction",
      derived("restriction", sequence(c), '<xs:any processContents="lax"/>'),
    ],
  ])("is checked in %s", (_where, declarations) => {
    const globalCodes = errorCodes("<c>abcdef</c>", c);
    expect(globalCodes).toContain("RANGE_VIOLATION");
    expect(errorCodes("<r><c>abcdef</c></r>", declarations)).toEqual(globalCodes);
    expect(errorCodes("<r><c>ab</c></r>", declarations)).toEqual([]);
  });

  it("is checked two levels deep", () => {
    const declarations = root(
      sequence(`<xs:element name="m"><xs:complexType>${sequence(c)}</xs:complexType></xs:element>`),
    );
    expect(errorCodes("<r><m><c>abcdef</c></m></r>", declarations)).toContain("RANGE_VIOLATION");
    expect(errorCodes("<r><m><c>ab</c></m></r>", declarations)).toEqual([]);
  });

  it.each([
    {
      what: "an enumeration",
      type: restrict("xs:string", '<xs:enumeration value="a"/><xs:enumeration value="b"/>'),
      right: "b",
      wrong: "z",
    },
    {
      what: "minInclusive",
      type: restrict("xs:integer", '<xs:minInclusive value="5"/>'),
      right: "5",
      wrong: "4",
    },
    { what: "a list", type: '<xs:list itemType="xs:int"/>', right: "1 2", wrong: "1 x" },
    {
      what: "a union",
      type: '<xs:union memberTypes="xs:int xs:boolean"/>',
      right: "true",
      wrong: "x",
    },
    {
      what: "a union with inline members",
      type: `<xs:union><xs:simpleType>${restrict("xs:int", "")}</xs:simpleType><xs:simpleType>${restrict("xs:boolean", "")}</xs:simpleType></xs:union>`,
      right: "true",
      wrong: "x",
    },
    {
      what: "a restriction of a named type",
      type: restrict("Short", '<xs:minLength value="2"/>'),
      right: "abcd",
      wrong: "a",
    },
    {
      what: "the facets of the named base type",
      type: restrict("Short", '<xs:minLength value="2"/>'),
      right: "ab",
      wrong: "abcde",
    },
    {
      what: "a restriction of a named list",
      type: restrict("Ints", '<xs:maxLength value="2"/>'),
      right: "1 2",
      wrong: "1 2 3",
    },
    {
      what: "the length of a binary value",
      type: restrict("xs:hexBinary", '<xs:maxLength value="2"/>'),
      right: "abcd",
      wrong: "abcdef",
    },
    {
      what: "XSD escapes in a pattern",
      type: restrict("xs:string", '<xs:pattern value="\\i\\c*"/>'),
      right: "\u00e9t\u00e9",
      wrong: "1a",
    },
  ])("supports $what", ({ type, right, wrong }) => {
    const nested = root(sequence(element(type)));
    const globalCodes = errorCodes(`<c>${wrong}</c>`, element(type));
    expect(globalCodes).not.toEqual([]);
    expect(errorCodes(`<r><c>${right}</c></r>`, nested)).toEqual([]);
    expect(errorCodes(`<r><c>${wrong}</c></r>`, nested)).toEqual(globalCodes);
  });

  it.each([
    ["another prefix", "xsd:", "xmlns:xsd"],
    ["the default namespace", "", "xmlns"],
  ])("reads built-in types under %s", (_how, prefix, declaration) => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${declaration}="http://www.w3.org/2001/XMLSchema">${root(
      sequence(element(restrict(`${prefix}integer`, '<xs:minInclusive value="5"/>'))),
    )}</xs:schema>`;
    expect(schemaErrorCodes("<r><c>5</c></r>", xsd)).toEqual([]);
    expect(schemaErrorCodes("<r><c>4</c></r>", xsd)).toEqual(["RANGE_VIOLATION"]);
  });

  it("does not apply the facets of a list item or union member to the whole value", () => {
    const member = (base: string, facets: string): string =>
      `<xs:simpleType>${restrict(base, facets)}</xs:simpleType>`;
    const code = member("xs:string", '<xs:pattern value="[A-Z]+"/>');

    const union = root(sequence(element(`<xs:union>${code}${member("xs:int", "")}</xs:union>`)));
    expect(errorCodes("<r><c>AB</c></r>", union)).toEqual([]);
    expect(errorCodes("<r><c>12</c></r>", union)).toEqual([]);
    expect(errorCodes("<r><c>ab</c></r>", union)).toEqual(["TYPE_MISMATCH"]);

    const list = root(sequence(element(`<xs:list>${member("xs:int", "")}</xs:list>`)));
    expect(errorCodes("<r><c>1 2</c></r>", list)).toEqual([]);
  });

  it("lets a repeated choice repeat an alternative", () => {
    const xsd = root(`<xs:choice maxOccurs="unbounded">${c}</xs:choice>`);
    expect(errorCodes("<r><c>a</c><c>b</c></r>", xsd)).toEqual([]);
    expect(errorCodes("<r><c>a</c><c>abc</c></r>", xsd)).toContain("RANGE_VIOLATION");
  });

  it("keeps what the element declares when it restricts a named type", () => {
    const type = restrict("Short", '<xs:minLength value="2"/>');
    const nil = '<r><c xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/></r>';
    expect(errorCodes(nil, root(sequence(element(type, 'nillable="true"'))))).toEqual([]);

    const fixed = root(sequence(element(type, 'fixed="abc"')));
    expect(errorCodes("<r><c>abc</c></r>", fixed)).toEqual([]);
    expect(errorCodes("<r><c>abd</c></r>", fixed)).toHaveLength(1);

    const all = root(`<xs:all>${element(type)}<xs:element name="d" type="xs:string"/></xs:all>`);
    expect(errorCodes("<r><d>x</d><c>abc</c></r>", all)).toEqual([]);
  });
});
