import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const XSD = "http://www.w3.org/2001/XMLSchema";

const codes = (xml: string, xsd: string) =>
  new Checkr().validate(xml, xsd).errors.map((error) => error.code);

/** `declared` goes on the element that names the type, `onSchema` on the root of the schema. */
const FORMS = [
  { form: "xs:", prefix: "xs:", onSchema: "", declared: "" },
  { form: "xsd:", prefix: "xsd:", onSchema: `xmlns:xsd="${XSD}"`, declared: "" },
  { form: "another prefix", prefix: "q:", onSchema: `xmlns:q="${XSD}"`, declared: "" },
  { form: "no prefix", prefix: "", onSchema: `xmlns="${XSD}"`, declared: "" },
  { form: "a local prefix", prefix: "l:", onSchema: "", declared: `xmlns:l="${XSD}"` },
  {
    form: "a local prefix that the root binds elsewhere",
    prefix: "l:",
    onSchema: 'xmlns:l="urn:other"',
    declared: `xmlns:l="${XSD}"`,
  },
];

describe.each(FORMS)("a built-in type under $form", ({ prefix, onSchema, declared }) => {
  const schema = (content: string) =>
    `<xs:schema xmlns:xs="${XSD}" ${onSchema}>${content}</xs:schema>`;
  const attribute = (name: string, type: string) =>
    `<xs:attribute name="${name}" type="${prefix}${type}" ${declared}/>`;
  const items = (attributes: string) =>
    schema(`<xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="i" maxOccurs="unbounded"><xs:complexType>${attributes}</xs:complexType></xs:element>
    </xs:sequence></xs:complexType></xs:element>`);
  const simpleType = (body: string) =>
    schema(`<xs:element name="r"><xs:simpleType>${body}</xs:simpleType></xs:element>`);

  it("checks the value of an element", () => {
    const xsd = schema(`<xs:element name="r" type="${prefix}int" ${declared}/>`);
    expect(codes("<r>1</r>", xsd)).toEqual([]);
    expect(codes("<r>abc</r>", xsd)).toEqual(["TYPE_MISMATCH"]);
  });

  it("checks the value of an attribute", () => {
    const xsd = items(attribute("a", "int"));
    expect(codes('<r><i a="1"/></r>', xsd)).toEqual([]);
    expect(codes('<r><i a="abc"/></r>', xsd)).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it("checks the facets and the value of a restriction", () => {
    const xsd = simpleType(
      `<xs:restriction base="${prefix}int" ${declared}><xs:maxInclusive value="5"/></xs:restriction>`,
    );
    expect(codes("<r>5</r>", xsd)).toEqual([]);
    expect(codes("<r>9</r>", xsd)).toEqual(["RANGE_VIOLATION"]);
    expect(codes("<r>abc</r>", xsd)).toContain("TYPE_MISMATCH");
  });

  it("checks list items and union members", () => {
    const list = simpleType(`<xs:list itemType="${prefix}int" ${declared}/>`);
    expect(codes("<r>1 2</r>", list)).toEqual([]);
    expect(codes("<r>1 x</r>", list)).toEqual(["TYPE_MISMATCH"]);

    const union = simpleType(`<xs:union memberTypes="${prefix}int ${prefix}boolean" ${declared}/>`);
    expect(codes("<r>true</r>", union)).toEqual([]);
    expect(codes("<r>x</r>", union)).toEqual(["TYPE_MISMATCH"]);
  });

  it("checks IDs and references to them", () => {
    const xsd = items(
      attribute("id", "ID") + attribute("ref", "IDREF") + attribute("refs", "IDREFS"),
    );
    expect(codes('<r><i id="a"/><i id="b" ref="a" refs="a b"/></r>', xsd)).toEqual([]);
    expect(codes('<r><i id="a"/><i id="a"/></r>', xsd)).toEqual(["DUPLICATE_ID"]);
    expect(codes('<r><i id="a" ref="z"/></r>', xsd)).toEqual(["UNRESOLVED_IDREF"]);
    expect(codes('<r><i id="a" refs="a z"/></r>', xsd)).toEqual(["UNRESOLVED_IDREF"]);
  });
});

describe("a type of the schema with the name of a built-in one", () => {
  const restriction = (name: string, base: string, facets: string) =>
    `<xsd:simpleType name="${name}"><xsd:restriction base="${base}">${facets}</xsd:restriction></xsd:simpleType>`;
  const OWN_TYPES =
    restriction("string", "xsd:string", '<xsd:maxLength value="2"/>') +
    restriction("ID", "xsd:int", "");
  const root = (type: string) =>
    `<xsd:element name="r"><xsd:complexType><xsd:sequence>
      <xsd:element name="i" type="${type}" maxOccurs="unbounded"/>
    </xsd:sequence></xsd:complexType></xsd:element>`;

  it.each([
    { how: "a prefix", own: "t:", namespaces: 'xmlns:t="urn:t"' },
    { how: "no prefix", own: "", namespaces: 'xmlns="urn:t"' },
    { how: "the prefix xs", own: "xs:", namespaces: 'xmlns:xs="urn:t"' },
  ])("is used under $how", ({ own, namespaces }) => {
    const check = (type: string, first: string, second: string) =>
      codes(
        `<t:r xmlns:t="urn:t"><i>${first}</i><i>${second}</i></t:r>`,
        `<xsd:schema xmlns:xsd="${XSD}" ${namespaces} targetNamespace="urn:t">${OWN_TYPES}${root(type)}</xsd:schema>`,
      );
    expect(check(`${own}string`, "ab", "abc")).toEqual(["RANGE_VIOLATION"]);
    expect(check("xsd:string", "ab", "abc")).toEqual([]);
    expect(check(`${own}ID`, "1", "1")).toEqual([]);
    expect(check(`${own}ID`, "1", "a")).toEqual(["TYPE_MISMATCH"]);
    expect(check("xsd:ID", "a", "a")).toEqual(["DUPLICATE_ID"]);
  });
});
