import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

/** The codes for a document and the declarations of a schema. */
const codesOf = (xml: string, declarations: string, xsdVersion: "1.0" | "1.1" = "1.1") => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declarations}</xs:schema>`;
  return new Checkr({ xsdVersion }).validate(xml, xsd).errors.map(({ code }) => code);
};

const INVALID = ["SCHEMA_INVALID"];
const MISSING = ["MISSING_REQUIRED_ELEMENT"];
const XSI =
  'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xs="http://www.w3.org/2001/XMLSchema"';

const any = (attributes = ""): string => `<xs:any processContents="skip" ${attributes}/>`;
const element = (name: string, attributes = ""): string =>
  `<xs:element name="${name}" ${attributes}/>`;
const sequence = (content: string, attributes = ""): string =>
  `<xs:sequence ${attributes}>${content}</xs:sequence>`;
/** An element `r` with this content. */
const root = (content: string): string =>
  `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;

describe("an element next to an xs:any that also accepts it", () => {
  const OPTIONAL = root(sequence(element("a", 'type="xs:int" minOccurs="0"') + any()));

  it.each([
    ["<r><b/></r>", []],
    ["<r><a>1</a><b/></r>", []],
    ["<r><a>1</a><a>x</a></r>", []],
    ["<r><a>x</a><b/></r>", ["TYPE_MISMATCH"]],
    ["<r/>", MISSING],
  ])("takes the child: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, OPTIONAL)).toEqual(expected);
  });

  it("takes the child also when only the xs:any would make the content fit", () => {
    expect(codesOf("<r><a>1</a></r>", OPTIONAL)).toEqual(MISSING);
  });

  it("is an ambiguous content model in 1.0", () => {
    expect(codesOf("<r><b/></r>", OPTIONAL, "1.0")).toEqual(INVALID);
  });

  it("wins in an xs:choice, whatever the order", () => {
    const xsd = root(`<xs:choice>${any()}${element("a", 'type="xs:int"')}</xs:choice>`);
    expect(codesOf("<r><a>x</a></r>", xsd)).toEqual(["TYPE_MISMATCH"]);
    expect(codesOf("<r><b>x</b></r>", xsd)).toEqual([]);
  });

  it("does not make two elements, or two wildcards, that compete right", () => {
    const elements = sequence(element("a", 'minOccurs="0"') + element("a"));
    expect(codesOf("<r><a/></r>", root(elements))).toEqual(INVALID);
    expect(codesOf("<r><a/></r>", root(sequence(any('minOccurs="0"') + any())))).toEqual(INVALID);
  });

  it("matches repeated groups", () => {
    const nested = root(
      sequence(
        sequence(element("a", 'maxOccurs="2"') + element("b"), 'maxOccurs="2"') +
          any('minOccurs="0"'),
      ),
    );
    expect(codesOf("<r><a/><a/><b/><a/><b/><a/></r>", nested)).toEqual([]);
    expect(codesOf("<r><a/><b/><a/></r>", nested)).not.toEqual([]);
  });

  it("stays fast for a counted group of a counted element", () => {
    const counted = sequence(element("a", 'maxOccurs="5000"'), 'maxOccurs="5000"');
    const xsd = root(sequence(counted + any('minOccurs="0"')));
    const start = performance.now();
    expect(codesOf(`<r>${"<a/>".repeat(1000)}</r>`, xsd)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe("an element that an xs:any accepts and the content also declares", () => {
  const xsd = (processContents: string) =>
    root(
      sequence(element("e", 'type="xs:int"') + `<xs:any processContents="${processContents}"/>`),
    );

  it.each([
    ["<r><e>1</e><e>2</e></r>", []],
    ["<r><e>1</e><e>x</e></r>", ["TYPE_MISMATCH"]],
    [`<r ${XSI}><e>1</e><e xsi:type="xs:byte">2</e></r>`, []],
    [`<r ${XSI}><e>1</e><e xsi:type="xs:date">2020-01-01</e></r>`, ["TYPE_MISMATCH"]],
  ])("must have a type that fits: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, xsd("lax"))).toEqual(expected);
    expect(codesOf(xml, xsd("strict"))).toEqual(expected);
  });

  it("is not looked at with processContents skip", () => {
    expect(codesOf("<r><e>1</e><e>x</e></r>", xsd("skip"))).toEqual([]);
  });

  it("cannot be a global element with another type", () => {
    const other = xsd("lax") + element("e", 'type="xs:date"');
    expect(codesOf("<r><e>1</e><e>2020-01-01</e></r>", other)).toEqual(["TYPE_MISMATCH"]);
  });
});

describe("an xs:any that a restriction makes wider", () => {
  it.each(["x y r", "y r x", "r x y"])("is a mistake in any order of the elements: %s", (order) => {
    const derivation =
      `<xs:complexType name="B">${sequence(any('notQName="##defined"'))}</xs:complexType>` +
      '<xs:complexType name="R"><xs:complexContent><xs:restriction base="B">' +
      `${sequence(any('notQName="x"'))}</xs:restriction></xs:complexContent></xs:complexType>`;
    const globals = order.split(" ").map((name) => element(name, 'type="R"'));
    expect(codesOf("<r><z/></r>", derivation + globals.join(""))).toEqual(INVALID);
  });
});

describe("the xs:anyAttribute of a derived type", () => {
  const derived = (kind: string, base: string, own: string): string =>
    `<xs:complexType name="B"><xs:anyAttribute processContents="skip" ${base}/></xs:complexType>` +
    `<xs:complexType name="D"><xs:complexContent><xs:${kind} base="B">` +
    `<xs:anyAttribute processContents="skip" ${own}/></xs:${kind}></xs:complexContent></xs:complexType>` +
    element("r", 'type="D"') +
    '<xs:attribute name="known"/>';

  it.each([
    ['notNamespace="urn:a"', 'namespace="urn:b"', []],
    ['notNamespace="urn:a"', 'namespace="urn:a urn:b"', INVALID],
    ['notNamespace="urn:a"', "", INVALID],
    ['notQName="x"', 'notQName="x y"', []],
    ['notQName="x y"', 'notQName="x"', INVALID],
    ['notQName="x"', 'namespace="urn:b"', []],
    ['notQName="##defined"', 'notQName="known"', INVALID],
  ])("may not be wider in a restriction: %s by %s gives %j", (base, own, expected) => {
    expect(codesOf("<r/>", derived("restriction", base, own))).toEqual(expected);
  });

  it("is compared by its namespaces only in 1.0", () => {
    const xsd = derived("restriction", 'notQName="x y"', 'notQName="x"');
    expect(codesOf("<r/>", xsd, "1.0")).toEqual([]);
  });

  it("allows in an extension what one of the two allows", () => {
    const xsd = derived("extension", 'notQName="x y"', 'notQName="x z"');
    expect(codesOf("<r y='1' z='1'/>", xsd)).toEqual([]);
    expect(codesOf("<r x='1'/>", xsd)).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it("leaves out ##defined in an extension unless both have it", () => {
    const one = derived("extension", 'notQName="##defined"', 'notQName="known"');
    expect(codesOf("<r known='1'/>", one)).toEqual([]);
    const both = derived("extension", 'notQName="##defined"', 'notQName="##defined"');
    expect(codesOf("<r known='1'/>", both)).toEqual(["ATTRIBUTE_INVALID"]);
  });
});

describe("a notQName", () => {
  it("may not have a prefix that is not declared", () => {
    const xsd = root(sequence(any('notQName="p:a"')));
    expect(codesOf("<r><b/></r>", xsd)).toEqual(INVALID);
  });

  it("keeps two wildcards apart only by their namespaces", () => {
    const pair = (first: string, second: string) =>
      root(sequence(any(`minOccurs="0" ${first}`) + any(second)));
    expect(codesOf("<r><b/></r>", pair('notNamespace="##local"', 'namespace="##local"'))).toEqual(
      [],
    );
    expect(codesOf("<r><b/></r>", pair('notQName="b"', ""))).toEqual(INVALID);
  });
});
