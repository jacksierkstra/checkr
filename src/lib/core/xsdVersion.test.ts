import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

const VC = 'xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning"';
const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${VC} ${attributes}>${body}<xs:element name="r"/></xs:schema>`;

const errorsOf = (xsdVersion: XsdVersion | undefined, xsd: string) =>
  new Checkr({ xsdVersion }).validate("<r/>", xsd).errors;

/** The offending text in each SCHEMA_INVALID error; any other code stays visible. */
const mistakes = (xsdVersion: XsdVersion, body: string, attributes?: string): unknown[] =>
  errorsOf(xsdVersion, schema(body, attributes)).map(({ code, actual }) =>
    code === "SCHEMA_INVALID" ? actual : code,
  );

const unknown = (condition: string): string => `<xs:unknown ${condition}/>`;

describe("the xsdVersion option", () => {
  it("is 1.0 when it is left out", () => {
    const xsd = schema(unknown('vc:minVersion="1.1"') + "<xs:assert/>");
    const expected = new Checkr({ xsdVersion: "1.0" }).validate("<r/>", xsd);
    expect(new Checkr().validate("<r/>", xsd)).toEqual(expected);
    expect(new Checkr({}).validate("<r/>", xsd)).toEqual(expected);
    expect(errorsOf(undefined, xsd)).toEqual(expected.errors);
  });

  it.each(["1.2", "", 1.1, null])("throws for %j", (xsdVersion) => {
    expect(() => new Checkr({ xsdVersion: xsdVersion as XsdVersion })).toThrow(RangeError);
  });

  it("is not taken from the schema", () => {
    expect(mistakes("1.0", "<xs:assert/>", 'vc:minVersion="1.1"')).toEqual(["xs:assert"]);
  });
});

describe("conditional inclusion in XSD 1.1", () => {
  it.each([
    'vc:minVersion="1.2"',
    'vc:maxVersion=" 1.1 "',
    'vc:typeAvailable="xs:int xs:none"',
    'vc:typeUnavailable="xs:int"',
    'vc:typeUnavailable=""',
    'vc:facetAvailable="xs:none"',
    'vc:facetUnavailable="xs:pattern"',
  ])("leaves out an element with %s", (condition) => {
    expect(mistakes("1.1", unknown(condition))).toEqual([]);
  });

  it.each([
    'vc:minVersion="1.1"',
    'vc:maxVersion="1.2"',
    'vc:typeAvailable=""',
    'vc:typeUnavailable="xs:int xs:none"',
    'vc:facetUnavailable="vc:pattern"',
  ])("keeps an element with %s", (condition) => {
    expect(mistakes("1.1", unknown(condition))).toEqual(["xs:unknown"]);
  });

  it("leaves out an element of another namespace", () => {
    expect(mistakes("1.1", '<other vc:minVersion="2"/>')).toEqual([]);
  });

  it.each([
    ["minVersion", "1.1.3"],
    ["maxVersion", ""],
    ["typeAvailable", "none:int"],
    ["typeUnavailable", "xs:int 23"],
    ["facetAvailable", "a:b:c"],
    ["facetUnavailable", ":a"],
  ])("reports a vc:%s of '%s', which 1.0 ignores", (name, value) => {
    const body = `<xs:element name="e" vc:${name}="${value}"/>`;
    expect(mistakes("1.1", body)).toEqual([value]);
    expect(mistakes("1.0", body)).toEqual([]);
  });

  it("takes an excluded xs:schema for an empty one", () => {
    const xsd = schema("<xs:unknown/>", 'vc:minVersion="2" finalDefault="wrong"');
    expect(errorsOf("1.1", xsd).map(({ code }) => code)).toEqual(
      new Checkr()
        .validate("<r/>", '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>')
        .errors.map(({ code }) => code),
    );
    expect(mistakes("1.0", "<xs:unknown/>", 'vc:minVersion="2"')).toEqual(["xs:unknown"]);
  });
});

describe("the message about a part of XSD 1.1", () => {
  const type = (content: string) => `<xs:complexType name="t">${content}</xs:complexType>`;
  const namesOption = (body: string, attributes?: string): boolean[] =>
    errorsOf("1.0", schema(body, attributes)).map(({ message }) => message.includes("xsdVersion"));

  it.each([
    ["an element", '<xs:override schemaLocation="o.xsd"/>'],
    ["a local attribute", type('<xs:attribute name="a" targetNamespace="urn:a"/>')],
  ])("names the option for %s, in 1.0 only", (_, body) => {
    expect(namesOption(body)).toEqual([true]);
    const [error] = errorsOf("1.1", schema(body));
    expect(error.code).toBe("SCHEMA_INVALID");
    expect(error.message).not.toContain("xsdVersion");
  });

  it("names the option for an attribute that 1.1 accepts", () => {
    expect(namesOption("", 'defaultAttributes="a"')).toEqual([true]);
    const selector = `<xs:element name="e"><xs:unique name="u">
      <xs:selector xpath="a" xpathDefaultNamespace="##local"/><xs:field xpath="a"/>
    </xs:unique></xs:element>`;
    expect(namesOption(selector)).toEqual([true]);
    expect(errorsOf("1.1", schema(selector)).map(({ code }) => code)).not.toContain(
      "SCHEMA_INVALID",
    );
  });

  it.each([
    ["an element that no version has", "<xs:unknown/>"],
    ["an element of another namespace", "<assert/>"],
    [
      "an attribute in a place where 1.1 does not have it either",
      '<xs:element name="e" targetNamespace="u"/>',
    ],
  ])("does not name the option for %s", (_, body) => {
    expect(namesOption(body)).toEqual([false]);
  });
});
