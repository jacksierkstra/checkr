import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}<xs:element name="r"/></xs:schema>`;

/** The offending text in each SCHEMA_INVALID error; any other code stays visible. */
const mistakes = (body: string, attributes?: string): unknown[] =>
  new Checkr()
    .validate("<r/>", schema(body, attributes))
    .errors.map(({ code, actual }) => (code === "SCHEMA_INVALID" ? actual : code));

const type = (content: string): string => `<xs:complexType name="t">${content}</xs:complexType>`;
const particle = (attributes: string, content = ""): string =>
  type(`<xs:sequence><xs:element ${attributes}>${content}</xs:element></xs:sequence>`);
const simple = (content: string): string => `<xs:simpleType name="s">${content}</xs:simpleType>`;
const restriction = (facets: string): string =>
  simple(`<xs:restriction base="xs:string">${facets}</xs:restriction>`);

const NOTE = "<xs:annotation/>";
const INLINE = '<xs:simpleType><xs:restriction base="xs:int"/></xs:simpleType>';
const VC = "xmlns:vc='http://www.w3.org/2007/XMLSchema-versioning'";

describe("the structure of a schema", () => {
  it.each([
    ["an attribute that does not exist", particle('name="e" minOccur="0"'), "minOccur"],
    ["an attribute in the wrong place", '<xs:element name="e" minOccurs="0"/>', "minOccurs"],
    ["an attribute of the XSD namespace", '<xs:element name="e" xs:type="xs:int"/>', "xs:type"],
    ["a missing attribute", "<xs:element/>", "name"],
    ["a missing facet value", restriction("<xs:length/>"), "value"],
    ["a name with a prefix", '<xs:element name="x:e"/>', "x:e"],
    ["an attribute with the name xmlns", '<xs:attribute name="xmlns"/>', "xmlns"],
    ["maxOccurs that is not a number", particle('name="e" maxOccurs="many"'), "many"],
    ["a negative minOccurs", particle('name="e" minOccurs="-1"'), "-1"],
    ["minOccurs above maxOccurs", particle('name="e" minOccurs="3" maxOccurs="2"'), "3"],
    ["an unknown use", type('<xs:attribute name="a" use="sometimes"/>'), "sometimes"],
    ["an unknown derivation", '<xs:element name="e" final="list"/>', "list"],
    [
      "a wildcard with ##any in a list",
      type('<xs:anyAttribute namespace="##any urn:a"/>'),
      "##any urn:a",
    ],
    [
      "an element that repeats in an xs:all",
      type('<xs:all><xs:element name="e" maxOccurs="2"/></xs:all>'),
      "2",
    ],
    [
      "two annotations",
      `<xs:element name="e">${NOTE}${NOTE}</xs:element>`,
      "annotation annotation",
    ],
    [
      "children in the wrong order",
      type('<xs:attribute name="a"/><xs:sequence/>'),
      "attribute sequence",
    ],
    ["an element that is not allowed", type('<xs:element name="e"/>'), "xs:element"],
    ["an element that does not exist", "<xs:elemnt/>", "xs:elemnt"],
    ["an element of another namespace", "<other/>", "other"],
    ["text", type("text"), "text"],
    ["an id that is not a name", '<xs:element name="e" id="1"/>', "1"],
    ["an id that is used twice", '<xs:element name="e" id="i"/><xs:element name="f" id="i"/>', "i"],
  ])("reports %s", (_, body, actual) => {
    expect(mistakes(body)).toEqual([actual]);
  });

  it.each([
    ["ref and name", particle('name="e" ref="r"'), "element"],
    ["neither ref nor name", particle(""), "element"],
    ["ref and type", particle('ref="r" type="xs:int"'), "type"],
    ["ref and a type in place", particle('ref="r"', INLINE), "simpleType"],
    ["two types", `<xs:element name="e" type="xs:int">${INLINE}</xs:element>`, "simpleType"],
    ["default and fixed", '<xs:element name="e" default="1" fixed="1"/>', "fixed"],
    [
      "a default for a required attribute",
      type('<xs:attribute name="a" default="1" use="required"/>'),
      "required",
    ],
    [
      "two bases",
      simple(`<xs:restriction base="xs:int">${INLINE}</xs:restriction>`),
      "restriction",
    ],
    ["a list without an item type", simple("<xs:list/>"), "list"],
    ["a union without member types", simple("<xs:union/>"), "union"],
    ["a union with only an annotation", simple(`<xs:union>${NOTE}</xs:union>`), "union"],
    ["an empty xml:lang", '<xs:annotation><xs:documentation xml:lang=" "/></xs:annotation>', " "],
    ["a notQName that is no name", type('<xs:anyAttribute notQName="1"/>'), "1"],
    ["a notNamespace with ##any", type('<xs:anyAttribute notNamespace="##any"/>'), "##any"],
    [
      "a notQName that the wildcard does not allow anyway",
      type('<xs:anyAttribute notNamespace="##local" notQName="a xml:a"/>'),
      "a",
    ],
  ])("reports %s", (_, body, actual) => {
    expect(mistakes(body)).toEqual([actual]);
  });

  it("names the element and the attribute in the message", () => {
    const [error] = new Checkr().validate("<r/>", schema(particle('name="e" minOccur="0"'))).errors;
    expect(error.message).toContain('"minOccur"');
    expect(error.message).toContain('name="e"');
  });

  it("reports a root that is not xs:schema", () => {
    const errors = new Checkr().validate("<r/>", "<schema/>").errors;
    expect(errors.map(({ code }) => code)).toEqual(["SCHEMA_INVALID"]);
  });

  it("accepts what the schema for schemas allows", () => {
    const annotation =
      '<xs:annotation id="n"><xs:appinfo source="u">text<any thing="x"/></xs:appinfo></xs:annotation>';
    expect(mistakes(annotation + particle('name="e" xmlns:o="urn:o" o:minOccur="0"'))).toEqual([]);
    expect(mistakes(particle('name="e" minOccurs=" 0 " maxOccurs="unbounded"'))).toEqual([]);
    expect(mistakes("", 'blockDefault="#all" finalDefault="list union"')).toEqual([]);
  });
});

describe("the parts of a schema that are for another version of XSD", () => {
  it.each([
    `vc:minVersion="1.1"`,
    `vc:maxVersion="1.0"`,
    `vc:typeAvailable="xs:int xs:error"`,
    `vc:typeUnavailable="xs:int"`,
    `vc:facetAvailable="xs:assertion"`,
    `vc:facetUnavailable="xs:pattern"`,
  ])("leaves out an element with %s", (condition) => {
    expect(mistakes(`<xs:unknown ${VC} ${condition}/>`)).toEqual([]);
  });

  it.each([
    `vc:minVersion="1.0"`,
    `vc:maxVersion="1.1"`,
    `vc:typeAvailable="xs:int"`,
    `vc:facetUnavailable="xs:assertion"`,
  ])("keeps an element with %s", (condition) => {
    expect(mistakes(`<xs:unknown ${VC} ${condition}/>`)).toEqual(["xs:unknown"]);
  });
});
