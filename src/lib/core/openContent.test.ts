import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const schema = (body: string): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${body}</xs:schema>`;

const errorsOf = (xml: string, body: string, xsdVersion: "1.0" | "1.1" = "1.1") =>
  new Checkr({ xsdVersion }).validate(xml, schema(body)).errors;

/** The code and the element of each error. */
const faults = (children: string, body: string): string[] =>
  errorsOf(`<r>${children}</r>`, body).map(({ code, element }) => `${code} ${element}`);

const codes = (body: string): string[] => errorsOf("<r/>", body).map(({ code }) => code);

const open = (mode: string, any = 'namespace="urn:x" processContents="skip"'): string =>
  `<xs:openContent mode="${mode}"><xs:any ${any}/></xs:openContent>`;

const byDefault = (attributes: string): string =>
  `<xs:defaultOpenContent ${attributes}>
    <xs:any namespace="urn:x" processContents="skip"/>
  </xs:defaultOpenContent>`;

const root = (content: string, attributes = ""): string =>
  `<xs:element name="r"><xs:complexType ${attributes}>${content}</xs:complexType></xs:element>`;

const A = '<xs:element name="a" type="xs:int"/>';
const B = '<xs:element name="b" minOccurs="0"/>';
const X = '<x xmlns="urn:x"/>';
const Y = '<y xmlns="urn:y"/>';
const a = "<a>1</a>";

/** A base `t` and a type `r` that derives from it. */
const derived = (method: string, base: string, own: string): string =>
  `<xs:complexType name="t">${base}</xs:complexType>
  <xs:element name="r"><xs:complexType><xs:complexContent>
    <xs:${method} base="t">${own}</xs:${method}>
  </xs:complexContent></xs:complexType></xs:element>`;

describe("open content", () => {
  const groups = ["sequence", "all"];

  it.each(groups)("accepts an extra element anywhere in an xs:%s with interleave", (group) => {
    const body = root(`${open("interleave")}<xs:${group}>${A}${B}</xs:${group}>`);
    expect(faults(`${X}${a}${X}<b/>${X}`, body)).toEqual([]);
    expect(faults(`${X}${a}${Y}`, body)).toEqual(["UNEXPECTED_ELEMENT y"]);
    expect(faults(X, body)).toEqual(["MISSING_REQUIRED_ELEMENT a"]);
    expect(faults(`${a}${X}${a}`, body)).toEqual(["OCCURRENCE_VIOLATION a"]);
  });

  it.each(groups)("only accepts it after an xs:%s with suffix", (group) => {
    const body = root(`${open("suffix")}<xs:${group}>${A}${B}</xs:${group}>`);
    expect(faults(`${a}<b/>${X}${X}`, body)).toEqual([]);
    expect(faults(`${a}${X}<b/>`, body)).toEqual(["SEQUENCE_VIOLATION x"]);
    expect(faults(`${X}${a}${X}`, body)).toEqual(["SEQUENCE_VIOLATION x"]);
    expect(faults(X, body)).toEqual(["MISSING_REQUIRED_ELEMENT a"]);
  });

  it("accepts extra elements without an optional xs:all", () => {
    const body = root(`${open("suffix")}<xs:all minOccurs="0">${A}</xs:all>`);
    expect(faults(X, body)).toEqual([]);
    expect(faults("", body)).toEqual([]);
  });

  it("is interleave without a mode", () => {
    const body = root(
      open("suffix").replace(' mode="suffix"', "") + `<xs:sequence>${A}</xs:sequence>`,
    );
    expect(faults(X + a, body)).toEqual([]);
  });

  it("only takes what no particle can take", () => {
    const any = 'namespace="##local" processContents="skip"';
    const body = root(`${open("interleave", any)}<xs:sequence>${A}${B}</xs:sequence>`);
    expect(faults("<a>no</a>", body)).toEqual(["TYPE_MISMATCH a"]);
    expect(faults(`${a}<a>no</a><b/><b/>`, body)).toEqual([]);
    expect(faults("<b/>", body)).toEqual(["MISSING_REQUIRED_ELEMENT a"]);
    const required = `<xs:sequence>${A}<xs:element name="c"/></xs:sequence>`;
    expect(faults(a + a, root(open("interleave", any) + required))).toEqual([
      "MISSING_REQUIRED_ELEMENT c",
    ]);
  });

  it("applies processContents", () => {
    const withAny = (processContents: string) =>
      `<xs:element name="g" type="xs:int"/>` +
      root(
        open("suffix", `processContents="${processContents}"`) + `<xs:sequence>${A}</xs:sequence>`,
      );
    expect(faults(`${a}<g>no</g><h/>`, withAny("skip"))).toEqual([]);
    expect(faults(`${a}<g>no</g><h/>`, withAny("lax"))).toEqual(["TYPE_MISMATCH g"]);
    expect(faults(`${a}<g>1</g><h/>`, withAny("strict"))).toEqual(["UNEXPECTED_ELEMENT h"]);
    // An element with the name of a declared one must have a type that fits it
    expect(faults(`${a}<a>no</a>`, withAny("lax"))).toEqual(["TYPE_MISMATCH a"]);
  });

  it("opens empty content, but not for text", () => {
    const body = root(open("suffix"));
    expect(faults(X + X, body)).toEqual([]);
    expect(faults(Y, body)).toEqual(["UNEXPECTED_ELEMENT y"]);
    expect(faults("text", body)).toEqual(["TYPE_MISMATCH r"]);
    expect(faults(`text${X}`, root(open("suffix"), 'mixed="true"'))).toEqual([]);
  });

  it("leaves out the declared elements with ##definedSibling", () => {
    const any = 'processContents="skip" notQName="##definedSibling"';
    const body = root(`${open("interleave", any)}<xs:sequence>${A}${B}</xs:sequence>`);
    expect(faults(`${a}<c/>`, body)).toEqual([]);
    expect(faults(a + a, body)).toEqual(["OCCURRENCE_VIOLATION a"]);
  });

  it("compares alternatives with the global element that it accepts", () => {
    const type = '<xs:alternative type="xs:int"/>';
    const body = (processContents: string) =>
      '<xs:element name="e" type="xs:decimal"/>' +
      root(
        open("suffix", `processContents="${processContents}"`) +
          `<xs:sequence><xs:element name="e" type="xs:decimal">${type}</xs:element></xs:sequence>`,
      );
    expect(codes(body("lax"))).toEqual(["SCHEMA_INVALID"]);
    expect(faults("<e>1</e>", body("skip"))).toEqual([]);
  });
});

describe("xs:defaultOpenContent", () => {
  const sequence = `<xs:sequence>${A}</xs:sequence>`;

  it("applies to each type without an xs:openContent", () => {
    const schemaDefault = byDefault('mode="suffix"');
    expect(faults(a + X, schemaDefault + root(sequence))).toEqual([]);
    expect(faults(X + a, schemaDefault + root(sequence))).toEqual(["SEQUENCE_VIOLATION x"]);
    const none = root(`<xs:openContent mode="none"/>${sequence}`);
    expect(faults(a + X, schemaDefault + none)).toEqual(["UNEXPECTED_ELEMENT x"]);
    const other = root(open("suffix", 'namespace="urn:y" processContents="skip"') + sequence);
    expect(faults(a + X + Y, schemaDefault + other)).toEqual(["UNEXPECTED_ELEMENT x"]);
  });

  it("applies to empty content with appliesToEmpty only", () => {
    expect(faults(X, byDefault("") + root(""))).toEqual(["UNEXPECTED_ELEMENT x"]);
    expect(faults(X, byDefault('appliesToEmpty="true"') + root(""))).toEqual([]);
    expect(faults(X, byDefault("") + root("", 'mixed="true"'))).toEqual([]);
  });

  it("does not apply to simple content", () => {
    const simple = '<xs:simpleContent><xs:extension base="xs:int"/></xs:simpleContent>';
    const body = byDefault('appliesToEmpty="true"') + root(simple);
    expect(faults("1", body)).toEqual([]);
    expect(faults(X, body)).toContain("UNEXPECTED_ELEMENT x");
  });
});

describe("derivation with open content", () => {
  const sequence = `<xs:sequence>${A}</xs:sequence>`;
  const more = `<xs:sequence>${B}</xs:sequence>`;
  const Y_ONLY = 'namespace="urn:y" processContents="skip"';

  it("gives an extension what the base accepts", () => {
    const inherited = derived("extension", open("suffix") + sequence, more);
    expect(faults(`${a}<b/>${X}`, inherited)).toEqual([]);
    const none = `<xs:openContent mode="none"/>${more}`;
    expect(faults(a + X, derived("extension", open("suffix") + sequence, none))).toEqual([]);
    const both = derived(
      "extension",
      open("interleave") + sequence,
      open("interleave", Y_ONLY) + more,
    );
    expect(faults(X + a + Y, both)).toEqual([]);
    expect(faults(`${a}<z/>`, both)).toEqual(["UNEXPECTED_ELEMENT z"]);
  });

  it.each([
    ["interleave", "suffix", ["SCHEMA_INVALID"]],
    ["suffix", "interleave", []],
  ])("compares the modes of a base with %s and an extension with %s", (base, own, expected) => {
    expect(codes(derived("extension", open(base) + sequence, open(own) + more))).toEqual(
      expected.length > 0 ? expected : ["MISSING_REQUIRED_ELEMENT"],
    );
  });

  it("does not give a restriction the open content of its base", () => {
    const body = derived("restriction", open("suffix") + sequence, sequence);
    expect(faults(a + X, body)).toEqual(["UNEXPECTED_ELEMENT x"]);
  });

  it.each([
    ["no open content", "", open("suffix")],
    ["another namespace", open("suffix", Y_ONLY), open("suffix")],
    ["only the end", open("suffix"), open("interleave")],
    [
      "a stricter check",
      open("suffix", 'namespace="urn:x"'),
      open("suffix", 'namespace="urn:x" processContents="lax"'),
    ],
  ])("rejects a restriction that allows more than a base with %s", (_, base, own) => {
    expect(codes(derived("restriction", base + sequence, own + sequence))).toEqual([
      "SCHEMA_INVALID",
    ]);
  });

  it("accepts a restriction with open content that the xs:any of its base allows", () => {
    const any =
      '<xs:any namespace="urn:x" processContents="lax" minOccurs="0" maxOccurs="unbounded"/>';
    const own = `${open("interleave", 'namespace="urn:x"')}<xs:sequence/>`;
    expect(codes(derived("restriction", `<xs:sequence>${any}</xs:sequence>`, own))).toEqual([]);
    expect(codes(derived("restriction", "", own))).toEqual(["SCHEMA_INVALID"]);
  });
});

describe("the schema for open content", () => {
  it.each([
    ["no xs:any", root('<xs:openContent mode="suffix"/>')],
    ["an xs:any with the mode none", root(open("none"))],
    ["a mode that does not exist", root(open("prefix"))],
    ["minOccurs on its xs:any", root(open("suffix", 'minOccurs="0"'))],
    ["a place after the particle", root(`<xs:sequence/>${open("suffix")}`)],
    ["the mode none as the default", byDefault('mode="none"') + root("")],
    ["a default after a declaration", root("") + byDefault("")],
  ])("rejects %s", (_, body) => {
    expect(new Set(codes(body))).toEqual(new Set(["SCHEMA_INVALID"]));
  });

  it("is not there in XSD 1.0", () => {
    for (const body of [root(open("suffix")), byDefault("") + root("")]) {
      const [error, ...others] = errorsOf("<r/>", body, "1.0");
      expect(error.code).toBe("SCHEMA_INVALID");
      expect(error.message).toContain("xsdVersion");
      expect(others).toEqual([]);
    }
  });
});
