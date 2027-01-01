import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const INVALID = ["SCHEMA_INVALID"];
const MISSING = "MISSING_REQUIRED_ELEMENT";
const TOO_MANY = "OCCURRENCE_VIOLATION";

const all = (content: string, attributes = ""): string =>
  `<xs:all ${attributes}>${content}</xs:all>`;
const any = (attributes = ""): string => `<xs:any processContents="skip" ${attributes}/>`;
const element = (name: string, attributes = ""): string =>
  `<xs:element name="${name}" ${attributes}/>`;
const root = (content: string): string =>
  `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>`;
const group = (content: string): string => `<xs:group name="G">${content}</xs:group>`;
const base = (content: string, attributes = ""): string =>
  `<xs:complexType name="Base" ${attributes}>${content}</xs:complexType>`;
const derived = (method: string, content: string, attributes = ""): string =>
  root(
    `<xs:complexContent ${attributes}><xs:${method} base="Base">${content}</xs:${method}></xs:complexContent>`,
  );

const codesOf = (xml: string, declarations: string, xsdVersion: "1.0" | "1.1" = "1.1") =>
  new Checkr({ xsdVersion })
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declarations}</xs:schema>`,
    )
    .errors.map(({ code }) => code);

describe("an element that repeats in an xs:all", () => {
  const REPEATED = root(
    all(element("a", 'minOccurs="2" maxOccurs="3"') + element("b", 'type="xs:int"')),
  );

  it.each([
    ["<r><a/><b>1</b><a/></r>", []],
    ["<r><a/><a/><b>1</b><a/></r>", []],
    ["<r><a/><b>1</b></r>", [MISSING]],
    ["<r><a/><a/><b>1</b><a/><a/></r>", [TOO_MANY]],
    ["<r><a/><a/></r>", [MISSING]],
    ["<r><a/><b>x</b><a/></r>", ["TYPE_MISMATCH"]],
    ["<r><a/><c/><b>1</b><a/></r>", ["UNEXPECTED_ELEMENT"]],
  ])("%s gives %j", (xml, expected) => {
    expect(codesOf(xml, REPEATED)).toEqual(expected);
  });

  it("is a mistake in the schema in 1.0", () => {
    expect(codesOf("<r><a/><b>1</b><a/></r>", REPEATED, "1.0")).toEqual([...INVALID, ...INVALID]);
  });

  it("can be unbounded, and all of it optional", () => {
    const xsd = root(all(element("a", 'maxOccurs="unbounded"') + element("b"), 'minOccurs="0"'));
    expect(codesOf("<r/>", xsd)).toEqual([]);
    expect(codesOf(`<r>${"<a/>".repeat(20)}<b/>${"<a/>".repeat(20)}</r>`, xsd)).toEqual([]);
    expect(codesOf("<r><a/></r>", xsd)).toEqual([MISSING]);
  });

  it("never occurs when the xs:all has maxOccurs 0", () => {
    const xsd = root(all(element("a"), 'minOccurs="0" maxOccurs="0"'));
    expect(codesOf("<r/>", xsd)).toEqual([]);
    expect(codesOf("<r><a/></r>", xsd)).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("is ambiguous when it is there twice", () => {
    expect(codesOf("<r/>", root(all(element("a") + element("a"))))).toEqual(INVALID);
  });
});

describe("an xs:any in an xs:all", () => {
  const WILDCARD = root(all(any() + element("a", 'type="xs:int"')));

  it.each([
    ["<r><b/><a>1</a></r>", []],
    ["<r><a>1</a><a>x</a></r>", []],
    ["<r><a>x</a><b/></r>", ["TYPE_MISMATCH"]],
    ["<r><a>1</a></r>", [MISSING]],
    ["<r><b/></r>", [MISSING]],
    ["<r><a>1</a><a>1</a><b/></r>", [TOO_MANY]],
    ["<r><b/><a>1</a><c/></r>", [TOO_MANY]],
    ["<r><b/><c/><a>x</a></r>", [TOO_MANY, "TYPE_MISMATCH"]],
  ])("takes what no element has room for: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, WILDCARD)).toEqual(expected);
  });

  it("counts for each xs:any apart", () => {
    const two = root(
      all(
        any('namespace="urn:x" minOccurs="0" maxOccurs="5"') +
          any('namespace="urn:y" minOccurs="0"'),
      ),
    );
    const [x, y] = ['<e xmlns="urn:x"/>', '<e xmlns="urn:y"/>'];
    expect(codesOf(`<r>${x}${y}${x}</r>`, two)).toEqual([]);
    expect(codesOf(`<r>${x}${y}${y}</r>`, two)).toEqual([TOO_MANY]);
  });

  it("may not compete with another xs:any", () => {
    expect(codesOf("<r/>", root(all(any() + any())))).toEqual(INVALID);
  });

  it("is a mistake in the schema in 1.0", () => {
    expect(codesOf("<r><b/><a>1</a></r>", WILDCARD, "1.0")).toEqual(INVALID);
  });
});

describe("an xs:group in an xs:all", () => {
  const ref = (attributes = ""): string => `<xs:group ref="G" ${attributes}/>`;
  const GROUP = group(all(element("a", 'maxOccurs="2"') + element("b")));
  const REFERENCE = GROUP + root(all(element("c") + ref()));

  it.each([
    ["<r><a/><c/><b/><a/></r>", []],
    ["<r><a/><c/></r>", [MISSING]],
    ["<r><a/><a/><a/><b/><c/></r>", [TOO_MANY]],
  ])("adds its elements, in any order: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, REFERENCE)).toEqual(expected);
  });

  it("is a mistake in the schema in 1.0", () => {
    const xsd = group(all(element("a"))) + root(all(ref()));
    expect(codesOf("<r><a/></r>", xsd)).toEqual([]);
    expect(codesOf("<r><a/></r>", xsd, "1.0")).toEqual(INVALID);
  });

  it.each(['minOccurs="0"', 'maxOccurs="2"'])("must occur once: %s", (occurs) => {
    expect(codesOf("<r/>", GROUP + root(all(ref(occurs))))).toEqual(INVALID);
  });

  it.each(["sequence", "choice"])("cannot refer to an xs:%s", (kind) => {
    const xsd = group(`<xs:${kind}>${element("a")}</xs:${kind}>`) + root(all(ref()));
    expect(codesOf("<r><a/></r>", xsd)).toEqual(INVALID);
  });

  it("cannot put an xs:all in an xs:sequence", () => {
    expect(codesOf("<r/>", GROUP + root(`<xs:sequence>${ref()}</xs:sequence>`))).toEqual(INVALID);
  });
});

describe("an extension of an xs:all by an xs:all", () => {
  const BASE = base(all(element("a") + element("b", 'minOccurs="0"')));
  const EXTENDED = BASE + derived("extension", all(element("c", 'maxOccurs="2"')));

  it.each([
    ["<r><c/><a/><c/><b/></r>", []],
    ["<r><a/><b/></r>", [MISSING]],
    ["<r><c/></r>", [MISSING]],
  ])("is one xs:all: %s gives %j", (xml, expected) => {
    expect(codesOf(xml, EXTENDED)).toEqual(expected);
  });

  it("is a mistake in the schema in 1.0", () => {
    const xsd = BASE + derived("extension", all(element("c")));
    expect(codesOf("<r><c/><a/></r>", xsd)).toEqual([]);
    expect(codesOf("<r><a/><c/></r>", xsd, "1.0")[0]).toBe(INVALID[0]);
  });

  it("needs the same minOccurs", () => {
    const [optional, required] = [all(element("c"), 'minOccurs="0"'), all(element("c"))];
    const optionalBase = base(all(element("a"), 'minOccurs="0"'));
    expect(codesOf("<r><a/></r>", BASE + derived("extension", optional))).toContain(INVALID[0]);
    expect(codesOf("<r/>", optionalBase + derived("extension", required))).toContain(INVALID[0]);
    expect(codesOf("<r/>", optionalBase + derived("extension", optional))).toEqual([]);
  });

  it("cannot be one of mixed content without elements, which is an xs:sequence", () => {
    const extension = derived("extension", all(element("c")), 'mixed="true"');
    expect(codesOf("<r><c/></r>", base("", 'mixed="true"') + extension)).toEqual(INVALID);
    expect(codesOf("<r><c/></r>", base("", 'mixed="true"') + extension, "1.0")).toEqual([]);
  });

  it("cannot be one of an xs:sequence", () => {
    const sequence = base(`<xs:sequence>${element("a")}</xs:sequence>`);
    expect(codesOf("<r/>", sequence + derived("extension", all(element("c"))))).toEqual(INVALID);
  });
});

describe("a restriction of an xs:all by an xs:all", () => {
  const E = element("e", 'type="xs:int" minOccurs="0"');
  const restricted = (baseContent: string, content: string): string =>
    base(all(baseContent)) + derived("restriction", all(content));

  it("may have another order, which 1.0 does not allow", () => {
    const xsd = restricted(element("a") + element("b"), element("b") + element("a"));
    expect(codesOf("<r><a/><b/></r>", xsd)).toEqual([]);
    expect(codesOf("<r><a/><b/></r>", xsd, "1.0")).toEqual(INVALID);
  });

  it("cannot allow more of an element", () => {
    const xsd = restricted(element("a", 'maxOccurs="2"'), element("a", 'maxOccurs="3"'));
    expect(codesOf("<r><a/></r>", xsd)).toEqual(INVALID);
  });

  it("cannot leave an element to an xs:any that does not check it in the same way", () => {
    const lax = '<xs:any processContents="lax" minOccurs="0"/>';
    expect(codesOf("<r/>", restricted(E + any('minOccurs="0"'), any('minOccurs="0"')))).toEqual(
      INVALID,
    );
    expect(codesOf("<r/>", restricted(E + lax, lax))).toEqual(INVALID);
    const global = element("e", 'type="xs:int"');
    expect(codesOf("<r><e>1</e></r>", global + restricted(E + lax, lax))).toEqual([]);
    const ref = '<xs:element ref="e" minOccurs="0"/>';
    expect(codesOf("<r><e>1</e></r>", global + restricted(ref + lax, lax))).toEqual([]);
  });

  it("cannot give an element another type where an xs:any of the base accepts it", () => {
    const other = element("e", 'type="xs:string" minOccurs="0"');
    expect(codesOf("<r/>", restricted(any('minOccurs="0"') + E, other))).toEqual(INVALID);
  });
});
