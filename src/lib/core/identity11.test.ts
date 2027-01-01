import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

const INVALID = "SCHEMA_INVALID";
const DUPLICATE = "UNIQUENESS_VIOLATION";
const MISSING_FIELD = "MISSING_REQUIRED_ELEMENT";
const MISSING_KEY = "REFERENCE_VIOLATION";

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;

const errorsOf = (xml: string, xsd: string, version: XsdVersion = "1.1") =>
  new Checkr({ xsdVersion: version }).validate(xml, xsd).errors;
const codesOf = (...args: Parameters<typeof errorsOf>) => errorsOf(...args).map(({ code }) => code);

const constraint = (kind: string, attributes: string, selector: string, field = "@id"): string =>
  `<xs:${kind} ${attributes}><xs:selector xpath="${selector}"/><xs:field xpath="${field}"/></xs:${kind}>`;

describe("ref on an identity constraint", () => {
  const LIST = `<xs:complexType name="list"><xs:sequence>
      <xs:element name="a" type="item" minOccurs="0" maxOccurs="unbounded"/>
      <xs:element name="b" type="item" minOccurs="0" maxOccurs="unbounded"/>
    </xs:sequence></xs:complexType>
    <xs:complexType name="item"><xs:attribute name="id" type="xs:int"/></xs:complexType>`;
  const DECLARED =
    constraint("key", 'name="k"', "a") +
    constraint("unique", 'name="u"', "b") +
    constraint("keyref", 'name="kr" refer="k"', "b");
  const lists = (second: string, onRoot = ""): string =>
    schema(`${LIST}<xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="one" type="list">${DECLARED}</xs:element>
      <xs:element name="two" type="list">${second}</xs:element>
    </xs:sequence></xs:complexType>${onRoot}</xs:element>`);
  const ALL = '<xs:key ref="k"/><xs:unique ref="u"/><xs:keyref ref="kr"/>';
  const two = (content: string): string => `<r><one/><two>${content}</two></r>`;

  it.each([
    ['<a id="1"/><a id="2"/><b id="1"/><b/>', []],
    ['<a id="1"/><a id="01"/>', [DUPLICATE]],
    ["<a/>", [MISSING_FIELD]],
    ['<a id="1"/><b id="1"/><b id="1"/>', [DUPLICATE]],
    ['<b id="1"/>', [MISSING_KEY]],
  ])("applies the constraint to another element: %s gives %j", (content, expected) => {
    expect(codesOf(two(content), lists(ALL))).toEqual(expected);
    expect(codesOf(two(content), lists(""))).toEqual([]);
  });

  it("keeps the keys of two elements apart", () => {
    const xml = '<r><one><a id="1"/></one><two><a id="2"/><b id="1"/></two></r>';
    expect(codesOf(xml, lists(ALL))).toEqual([MISSING_KEY]);
  });

  it("shows a keyref around both elements the values of both, but not one that both have", () => {
    const keyref = constraint("keyref", 'name="outer" refer="k"', "*/b");
    const xsd = lists('<xs:key ref="k"/>', keyref);
    const xml = (ids: string[]) =>
      `<r><one><a id="1"/><a id="3"/></one><two><a id="2"/><a id="3"/>${ids.map((id) => `<b id="${id}"/>`).join("")}</two></r>`;
    expect(codesOf(xml(["1", "2"]), xsd)).toEqual([]);
    expect(errorsOf(xml(["3"]), xsd)).toMatchObject([{ code: MISSING_KEY, actual: "3" }]);
  });

  it("applies a constraint once to an element that has it twice", () => {
    expect(codesOf(two("<a/>"), lists('<xs:key ref="k"/><xs:key ref="k"/>'))).toEqual([
      MISSING_FIELD,
    ]);
  });

  it.each([
    ["an xs:unique for an xs:key", '<xs:key ref="u"/>'],
    ["an xs:key for an xs:unique", '<xs:unique ref="k"/>'],
    ["an xs:keyref for an xs:key", '<xs:key ref="kr"/>'],
    ["an xs:key for an xs:keyref", '<xs:keyref ref="k"/>'],
    ["a name that does not exist", '<xs:key ref="other"/>'],
    ["ref and refer", '<xs:keyref ref="kr" refer="k"/>'],
    ["ref and a selector", constraint("key", 'ref="k"', "a")],
    ["ref and name", '<xs:key ref="k" name="n"/>'],
    ["neither ref nor name", constraint("key", "", "a")],
    ["a name without a selector", '<xs:key name="n"/>'],
    ["an xs:keyref without refer", constraint("keyref", 'name="n"', "b")],
  ])("rejects %s", (_, content) => {
    expect(new Set(codesOf("<r><one/><two/></r>", lists(content)))).toEqual(new Set([INVALID]));
  });

  it("does not check one that only another schema may declare", () => {
    const xsd = schema(
      `<xs:import namespace="urn:o"/><xs:element name="r"><xs:key ref="o:k"/><xs:keyref ref="o:kr"/></xs:element>`,
      'xmlns:o="urn:o"',
    );
    expect(codesOf("<r/>", xsd)).toEqual([]);
  });

  it("is a mistake in the schema in 1.0", () => {
    const errors = errorsOf("<r><one/><two/></r>", lists('<xs:key ref="other"/>'), "1.0");
    expect(new Set(errors.map(({ code }) => code))).toEqual(new Set([INVALID]));
    expect(errors.map(({ actual }) => actual)).not.toContain("other");
  });
});

describe("xpathDefaultNamespace on an identity constraint", () => {
  const given = (value: string): string => `xpathDefaultNamespace="${value}"`;
  const xsd = (selector = "", field = "", onSchema = ""): string =>
    schema(
      `<xs:element name="r"><xs:complexType><xs:sequence>
        <xs:element name="a" maxOccurs="unbounded"><xs:complexType><xs:sequence>
          <xs:element name="b" type="xs:int"/>
        </xs:sequence></xs:complexType></xs:element>
      </xs:sequence></xs:complexType>
      <xs:unique name="u"><xs:selector xpath="a" ${selector}/><xs:field xpath="b" ${field}/></xs:unique></xs:element>`,
      `targetNamespace="urn:t" elementFormDefault="qualified" ${onSchema}`,
    );
  const XML = '<r xmlns="urn:t"><a><b>1</b></a><a><b>1</b></a></r>';
  const TARGET = given("##targetNamespace");

  it.each([
    ["nothing", xsd(), []],
    ["a URI", xsd(given("urn:t"), given("urn:t")), [DUPLICATE]],
    ["##targetNamespace", xsd(TARGET, TARGET), [DUPLICATE]],
    ["##targetNamespace on xs:schema", xsd("", "", TARGET), [DUPLICATE]],
    ["##local on the selector", xsd(given("##local"), "", TARGET), []],
    ["##local on the field", xsd("", given("##local"), TARGET), []],
    [
      "##defaultNamespace",
      xsd(`xmlns="urn:t" ${given("##defaultNamespace")}`, TARGET),
      [DUPLICATE],
    ],
    ["##defaultNamespace without one", xsd(given("##defaultNamespace"), TARGET), []],
  ])("finds elements by %s", (_, schemaText, expected) => {
    expect(codesOf(XML, schemaText)).toEqual(expected);
  });

  it("does not apply to attributes", () => {
    const attributes = schema(
      `<xs:element name="r"><xs:complexType><xs:sequence><xs:element name="a" maxOccurs="2">
        <xs:complexType><xs:attribute name="id"/></xs:complexType></xs:element></xs:sequence></xs:complexType>
        ${constraint("key", 'name="k"', "a")}</xs:element>`,
      `targetNamespace="urn:t" elementFormDefault="qualified" ${TARGET}`,
    );
    expect(codesOf('<r xmlns="urn:t"><a id="1"/><a id="1"/></r>', attributes)).toEqual([DUPLICATE]);
  });

  it("is a mistake in the schema in 1.0", () => {
    expect(codesOf(XML, xsd(TARGET), "1.0")).toEqual([INVALID]);
  });
});

describe("what a wildcard skips", () => {
  const xsd = (processContents: string, field = "@id"): string =>
    schema(`<xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element ref="a" maxOccurs="unbounded"/>
      <xs:element name="w" minOccurs="0"><xs:complexType><xs:sequence>
        <xs:any processContents="${processContents}"/>
      </xs:sequence></xs:complexType></xs:element>
    </xs:sequence></xs:complexType>${constraint("key", 'name="k"', ".//a", field)}</xs:element>
    <xs:element name="a"><xs:complexType>
      <xs:sequence><xs:any processContents="${processContents}" minOccurs="0"/></xs:sequence>
      <xs:attribute name="id"/><xs:anyAttribute processContents="${processContents}"/>
    </xs:complexType></xs:element>
    <xs:element name="b" type="xs:int"/><xs:attribute name="x" type="xs:int"/>`);

  it.each([
    ["an element without the field", '<r><a id="1"/><w><a/></w></r>', MISSING_FIELD, MISSING_FIELD],
    [
      "an element with the same value",
      '<r><a id="1"/><w><a id="1"/></w></r>',
      DUPLICATE,
      "TYPE_MISMATCH",
    ],
    ["an element below it", '<r><a id="1"/><w><c><a/></c></w></r>', MISSING_FIELD, MISSING_FIELD],
  ])("is not selected: %s", (_, xml, checked, in10) => {
    expect(codesOf(xml, xsd("skip"))).toEqual([]);
    expect(codesOf(xml, xsd("lax"))).toEqual([checked]);
    expect(codesOf(xml, xsd("skip"), "1.0")).toEqual([in10]);
  });

  it.each([
    ["an element", "b", "<r><a><b>1</b></a></r>", ["TYPE_MISMATCH"]],
    ["an attribute", "@x", '<r><a x="1"/></r>', ["TYPE_MISMATCH"]],
  ])("is no field: %s", (_, field, xml, in10) => {
    expect(codesOf(xml, xsd("skip", field))).toEqual([MISSING_FIELD]);
    expect(codesOf(xml, xsd("lax", field))).toEqual([]);
    expect(codesOf(xml, xsd("skip", field), "1.0")).toEqual(in10);
  });
});

describe("the identity constraints of an element in a restriction", () => {
  const restricted = (onOwn: string, onBase = constraint("key", 'name="k"', "b")): string => {
    const a = (type: string, constraints: string) =>
      `<xs:sequence><xs:element name="a" type="${type}">${constraints}</xs:element></xs:sequence>`;
    const item = (name: string) => `<xs:complexType name="${name}"><xs:sequence>
      <xs:element name="b" maxOccurs="9"><xs:complexType><xs:attribute name="id"/></xs:complexType></xs:element>
    </xs:sequence></xs:complexType>`;
    return schema(`${item("item")}
      <xs:complexType name="Base">${a("item", onBase)}</xs:complexType>
      <xs:element name="r"><xs:complexType><xs:complexContent><xs:restriction base="Base">
        ${a("item", onOwn)}
      </xs:restriction></xs:complexContent></xs:complexType></xs:element>`);
  };
  const XML = '<r><a><b id="1"/><b id="1"/></a></r>';

  it("can be those of the base, and more", () => {
    expect(codesOf(XML, restricted('<xs:key ref="k"/>'))).toEqual([DUPLICATE]);
    const more = `<xs:key ref="k"/>${constraint("unique", 'name="u"', "b")}`;
    expect(codesOf(XML, restricted(more))).toEqual([DUPLICATE, DUPLICATE]);
  });

  it("cannot be fewer", () => {
    expect(codesOf(XML, restricted(""))).toEqual([INVALID]);
    expect(codesOf(XML, restricted(constraint("key", 'name="other"', "b")))).toEqual([INVALID]);
  });

  it("are never there in 1.0", () => {
    expect(codesOf(XML, restricted(""), "1.0")).toEqual([]);
    expect(codesOf(XML, restricted(constraint("key", 'name="other"', "b")), "1.0")).toEqual([
      INVALID,
    ]);
  });
});
