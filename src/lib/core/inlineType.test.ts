import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const NAMED_TYPES = `
  <xs:complexType name="Base"><xs:sequence><xs:element name="b" type="xs:string" minOccurs="0"/></xs:sequence></xs:complexType>
  <xs:complexType name="Open"><xs:sequence><xs:any processContents="lax"/></xs:sequence></xs:complexType>
  <xs:complexType name="Priced"><xs:simpleContent><xs:extension base="xs:decimal">
    <xs:attribute name="currency" type="xs:string"/>
  </xs:extension></xs:simpleContent></xs:complexType>
  <xs:complexType name="Label"><xs:simpleContent><xs:extension base="xs:string"/></xs:simpleContent></xs:complexType>
  <xs:attributeGroup name="G"><xs:attribute name="a" type="xs:int" use="required"/></xs:attributeGroup>
  <xs:element name="z" type="xs:int"/>`;

const errorCodes = (xml: string, declarations: string): string[] =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${NAMED_TYPES}${declarations}</xs:schema>`,
    )
    .errors.map((error) => error.code);

const element = (name: string, type: string, attributes = ""): string =>
  `<xs:element name="${name}" ${attributes}><xs:complexType>${type}</xs:complexType></xs:element>`;
const sequence = (content: string): string => `<xs:sequence>${content}</xs:sequence>`;
const derive = (content: string, kind: string, base: string, body: string): string =>
  `<xs:${content}><xs:${kind} base="${base}">${body}</xs:${kind}></xs:${content}>`;

const REQUIRED_A = '<xs:attribute name="a" type="xs:int" use="required"/>';
const REQUIRED_D = sequence('<xs:element name="d" type="xs:string"/>');

const attribute = { type: REQUIRED_A, right: '<c a="1"/>', wrong: "<c/>" };
const simpleValue = {
  type: derive("simpleContent", "extension", "xs:int", REQUIRED_A),
  right: '<c a="1">5</c>',
  wrong: '<c a="1">x</c>',
};
const child = {
  type: derive("complexContent", "extension", "Base", REQUIRED_D),
  right: "<c><d/></c>",
  wrong: "<c/>",
};

describe("inline xs:complexType on a nested element", () => {
  it.each([
    { what: "a missing required attribute", ...attribute },
    { what: "an invalid attribute value", ...attribute, wrong: '<c a="x"/>' },
    { what: "an undeclared attribute", ...attribute, wrong: '<c a="1" q="1"/>' },
    {
      what: "a missing attribute from a group",
      ...attribute,
      type: '<xs:attributeGroup ref="G"/>',
    },
    { what: "a wrong simpleContent extension value", ...simpleValue },
    {
      what: "a wrong simpleContent restriction value",
      type: derive("simpleContent", "restriction", "Label", '<xs:maxLength value="2"/>'),
      right: "<c>ab</c>",
      wrong: "<c>abc</c>",
    },
    { what: "a missing child in an extension", ...child },
    {
      what: "a missing child in a restriction",
      ...child,
      type: derive("complexContent", "restriction", "Open", REQUIRED_D),
    },
  ])("rejects $what, one and two levels deep", ({ type, right, wrong }) => {
    const c = element("c", type);
    const once = element("r", sequence(c));
    const twice = element("r", sequence(element("m", sequence(c))));

    const globalCodes = errorCodes(wrong, c);
    expect(globalCodes).not.toEqual([]);
    expect(errorCodes(`<r>${wrong}</r>`, once)).toEqual(globalCodes);
    expect(errorCodes(`<r><m>${wrong}</m></r>`, twice)).toEqual(globalCodes);

    expect(errorCodes(right, c)).toEqual([]);
    expect(errorCodes(`<r>${right}</r>`, once)).toEqual([]);
    expect(errorCodes(`<r><m>${right}</m></r>`, twice)).toEqual([]);
  });

  it.each([
    ["extension", "Base"],
    ["restriction", "Open"],
  ])("is checked in a complexContent %s", (kind, base) => {
    for (const { type, right, wrong } of [attribute, simpleValue, child]) {
      const c = element("c", type);
      const xsd = element("r", derive("complexContent", kind, base, sequence(c)));
      expect(errorCodes(`<r>${wrong}</r>`, xsd)).toEqual(errorCodes(wrong, c));
      expect(errorCodes(`<r>${right}</r>`, xsd)).toEqual([]);
    }
  });

  it("keeps the occurrence of the nested element", () => {
    const c = (occurs: string): string => element("c", REQUIRED_A, occurs);
    const one = '<c a="1"/>';
    expect(errorCodes("<r/>", element("r", sequence(c(""))))).toEqual(["MISSING_REQUIRED_ELEMENT"]);
    expect(errorCodes("<r/>", element("r", sequence(c('minOccurs="0"'))))).toEqual([]);
    expect(errorCodes(`<r>${one}${one}</r>`, element("r", sequence(c(""))))).toEqual([
      "OCCURRENCE_VIOLATION",
    ]);
    const unbounded = element("r", sequence(c('maxOccurs="unbounded"')));
    expect(errorCodes(`<r>${one}${one}</r>`, unbounded)).toEqual([]);

    const choice = element("r", `<xs:choice>${c("")}<xs:element name="e"/></xs:choice>`);
    expect(errorCodes("<r><e/></r>", choice)).toEqual([]);
    expect(errorCodes("<r/>", choice)).toEqual(["CHOICE_VIOLATION"]);

    const all = element("r", `<xs:all>${c("")}<xs:element name="e"/></xs:all>`);
    expect(errorCodes(`<r><e/>${one}</r>`, all)).toEqual([]);
    expect(errorCodes("<r><e/></r>", all)).toEqual(["MISSING_REQUIRED_ELEMENT"]);
  });

  it.each([
    ["a ref", sequence('<xs:element ref="z"/>'), "<c><z>1</z></c>"],
    ["a nested sequence", sequence(sequence('<xs:element name="y"/>')), "<c><y/></c>"],
    [
      "an optional sequence",
      '<xs:sequence minOccurs="0"><xs:element name="y"/></xs:sequence>',
      "<c/>",
    ],
    [
      "a repeated choice",
      '<xs:choice maxOccurs="unbounded"><xs:element name="y"/></xs:choice>',
      "<c><y/><y/></c>",
    ],
    [
      "xs:any",
      sequence('<xs:any namespace="urn:q" processContents="lax"/>'),
      '<c><q xmlns="urn:q"/></c>',
    ],
    ["xs:anyAttribute", '<xs:anyAttribute processContents="lax"/>', '<c q="1"/>'],
  ])("accepts an extension with %s", (_what, body, right) => {
    const c = element("c", derive("complexContent", "extension", "Base", body));
    expect(errorCodes(`<r>${right}</r>`, element("r", sequence(c)))).toEqual([]);
  });

  it("keeps what the element declares next to an extension", () => {
    const type = derive("complexContent", "extension", "Base", REQUIRED_D);
    const nil = '<r><c xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/></r>';
    expect(errorCodes(nil, element("r", sequence(element("c", type, 'nillable="true"'))))).toEqual(
      [],
    );
  });

  it("inherits the attributes of a named simpleContent base", () => {
    const type = derive("simpleContent", "extension", "Priced", '<xs:attribute name="a"/>');
    const xsd = element("r", sequence(element("c", type)));
    expect(errorCodes('<r><c a="1" currency="EUR">5</c></r>', xsd)).toEqual([]);
    expect(errorCodes('<r><c q="1">5</c></r>', xsd)).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it.each([
    ["extension", "<r><c><c><c/></c></c></r>"],
    // It restricts the content to nothing
    ["restriction", "<r><c/></r>"],
  ])("accepts a type that contains its own %s", (kind, xml) => {
    const c = element("c", derive("complexContent", kind, "Tree", ""), 'minOccurs="0"');
    const xsd = `<xs:complexType name="Tree">${sequence(c)}</xs:complexType><xs:element name="r" type="Tree"/>`;
    expect(errorCodes(xml, xsd)).toEqual([]);
    expect(errorCodes("<r><q/></r>", xsd)).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it.each([
    ["itself", "Loop"],
    ["a group that references it", "Other"],
  ])("rejects a group that references %s", (_what, target) => {
    const ref = (name: string): string => `<xs:group ref="${name}"/>`;
    const groups = `<xs:group name="Loop">${sequence('<xs:element name="y"/>' + ref(target))}</xs:group>
      <xs:group name="Other">${sequence(ref("Loop"))}</xs:group>`;
    const plain = element("r", sequence(ref("Loop")));
    const derived = element(
      "r",
      derive("complexContent", "extension", "Base", sequence(ref("Loop"))),
    );
    expect(errorCodes("<r><y/></r>", groups + plain)).toContain("SCHEMA_INVALID");
    expect(errorCodes("<r><y/></r>", groups + derived)).toContain("SCHEMA_INVALID");
  });

  it("accepts a group that contains itself through an element with an extension", () => {
    const ref = '<xs:group ref="Loop" minOccurs="0"/>';
    const c = element("c", derive("complexContent", "extension", "Base", ref));
    const xsd = `<xs:group name="Loop">${sequence(c)}</xs:group>${element("r", sequence(ref))}`;
    expect(errorCodes("<r><c><c/></c></r>", xsd)).toEqual([]);
    expect(errorCodes("<r><q/></r>", xsd)).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("accepts a group that is used twice, also inside another group", () => {
    const ref = '<xs:group ref="Leaf"/>';
    const groups = `<xs:group name="Leaf">${sequence('<xs:element name="y"/>')}</xs:group>
      <xs:group name="Outer">${sequence(element("c", sequence(ref)) + element("d", sequence(ref)))}</xs:group>`;
    const xsd = groups + element("r", sequence('<xs:group ref="Outer"/>'));
    expect(errorCodes("<r><c><y/></c><d><y/></d></r>", xsd)).toEqual([]);
  });

  it("measures an attribute by the type behind its inline simpleType", () => {
    const measured = (base: string): string =>
      element(
        "c",
        `<xs:attribute name="a"><xs:simpleType><xs:restriction base="${base}">
        <xs:length value="2"/></xs:restriction></xs:simpleType></xs:attribute>`,
      );
    const types = `<xs:simpleType name="Ints"><xs:list itemType="xs:int"/></xs:simpleType>
      <xs:simpleType name="Name"><xs:restriction base="xs:QName"/></xs:simpleType>`;
    expect(errorCodes('<c a="foo bar"/>', measured("xs:NMTOKENS"))).toEqual([]);
    expect(errorCodes('<c a="12"/>', measured("xs:NMTOKENS"))).toEqual(["RANGE_VIOLATION"]);
    expect(errorCodes('<c a="100 200"/>', types + measured("Ints"))).toEqual([]);
    expect(errorCodes('<c a="p:name"/>', types + measured("Name"))).toEqual([]);
    expect(errorCodes('<c a="abc"/>', types + measured("xs:string"))).toEqual(["RANGE_VIOLATION"]);
  });
});
