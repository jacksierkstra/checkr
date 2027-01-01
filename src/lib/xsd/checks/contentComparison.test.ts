import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const INVALID = ["SCHEMA_INVALID"];
const OPTIONAL = 'minOccurs="0"';
const MANY = 'minOccurs="0" maxOccurs="unbounded"';

const group = (kind: string, content: string, occurs = ""): string =>
  `<xs:${kind} ${occurs}>${content}</xs:${kind}>`;
const sequence = (content: string, occurs = ""): string => group("sequence", content, occurs);
const choice = (content: string, occurs = ""): string => group("choice", content, occurs);
const all = (content: string, occurs = ""): string => group("all", content, occurs);
const e = (name: string, attributes = ""): string => `<xs:element name="${name}" ${attributes}/>`;
const ref = (name: string, attributes = ""): string => `<xs:element ref="${name}" ${attributes}/>`;
const any = (attributes = ""): string => `<xs:any ${attributes}/>`;
const open = (mode: string, attributes = ""): string =>
  `<xs:openContent mode="${mode}">${any(attributes)}</xs:openContent>`;
const times = (count: number, attributes: string): string =>
  Array.from({ length: count }, (_, i) => e(`e${i}`, attributes)).join("");

/** The mistakes in a schema with a type that restricts another one. */
const faults = (
  base: string,
  own: string,
  { more = "", xsdVersion = "1.1" }: { more?: string; xsdVersion?: "1.0" | "1.1" } = {},
): string[] =>
  new Checkr({ xsdVersion })
    .validate(
      "<root/>",
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="root" type="xs:string"/>${more}
        <xs:complexType name="Base">${base}</xs:complexType>
        <xs:complexType name="Own"><xs:complexContent>
          <xs:restriction base="Base">${own}</xs:restriction>
        </xs:complexContent></xs:complexType>
      </xs:schema>`,
    )
    .errors.map(({ code }) => code);

describe("a restriction in XSD 1.1", () => {
  it.each([
    ["another order in a choice", choice(e("a") + e("b")), choice(e("b") + e("a"))],
    [
      "a choice for optional parts",
      sequence(e("a") + e("b", OPTIONAL) + e("c", OPTIONAL), 'maxOccurs="2"'),
      sequence(e("a") + choice(e("b") + e("c")), 'maxOccurs="2"'),
    ],
    [
      "one part of a choice of groups",
      sequence(e("a") + choice(sequence(e("b", MANY) + e("c", MANY)) + sequence(e("d", MANY)))),
      sequence(e("a") + e("b", MANY) + e("c", MANY)),
    ],
  ])("may have %s, which 1.0 does not allow", (_, base, own) => {
    expect(faults(base, own)).toEqual([]);
    expect(faults(base, own, { xsdVersion: "1.0" })).toEqual(INVALID);
  });

  it.each([
    ["an element more", sequence(e("a")), sequence(e("a") + e("b", OPTIONAL))],
    ["another order", sequence(e("a") + e("b")), sequence(e("b") + e("a"))],
    ["a required element less", sequence(e("a") + e("b")), sequence(e("a"))],
    ["more rounds", sequence(e("a") + e("b"), 'maxOccurs="2"'), sequence(e("a") + e("b"), MANY)],
    ["an element where the base has none", "", sequence(e("a", OPTIONAL))],
  ])("cannot have %s", (_, base, own) => {
    expect(faults(base, own)).toEqual(INVALID);
    expect(faults(base, own, { xsdVersion: "1.0" })).toEqual(INVALID);
  });

  it("looks at what the xs:any takes that an xs:element wins from", () => {
    // `(a?, any)` does not accept a single `a`
    const base = sequence(e("a", OPTIONAL) + any('processContents="skip"'));
    expect(faults(base, sequence(any('processContents="skip"')))).toEqual(INVALID);
    expect(faults(base, sequence(any('processContents="skip" notQName="a"')))).toEqual([]);
    expect(faults(base, sequence(e("a") + any('processContents="skip"')))).toEqual([]);
  });
});

describe("a restriction with an xs:all", () => {
  const BASE = all(e("a", 'minOccurs="0" maxOccurs="5"') + e("b", 'maxOccurs="2"') + e("c", MANY));

  it.each([
    ["a sequence", sequence(e("c") + e("b") + e("a", OPTIONAL)), []],
    ["an element at two places", sequence(e("b") + e("a") + e("b")), []],
    ["too much at two places", sequence(e("b") + e("a") + e("b", 'maxOccurs="2"')), INVALID],
    ["a choice", choice(sequence(e("a") + e("b")) + sequence(e("c") + e("b"))), []],
    ["a choice that lacks an element", choice(e("a") + e("b")), INVALID],
    ["another xs:all", all(e("b", 'minOccurs="2" maxOccurs="2"') + e("a")), []],
    ["an xs:all that lacks an element", all(e("a") + e("c")), INVALID],
  ])("can be %s: %s gives %j", (_, own, expected) => {
    expect(faults(BASE, own)).toEqual(expected);
  });

  it("may leave out all of an optional one, or nothing that it needs", () => {
    const base = all(e("a") + e("b", OPTIONAL), OPTIONAL);
    expect(faults(base, all(e("a"), OPTIONAL))).toEqual([]);
    expect(faults(base, all(e("b"), OPTIONAL))).toEqual(INVALID);
    expect(faults(base, sequence(e("b")))).toEqual(INVALID);
  });

  it("adds up the members of a substitution group", () => {
    const more = `${e("head")}${e("x", 'substitutionGroup="head"')}${e("y", 'substitutionGroup="head"')}`;
    const base = all(ref("head", 'minOccurs="4" maxOccurs="6"') + e("b", OPTIONAL));
    const own = (occurs: string): string => all(ref("x", occurs) + ref("y", occurs));
    expect(faults(base, own('minOccurs="2" maxOccurs="3"'), { more })).toEqual([]);
    expect(faults(base, own('minOccurs="2" maxOccurs="4"'), { more })).toEqual(INVALID);
    expect(faults(base, own('minOccurs="1" maxOccurs="3"'), { more })).toEqual(INVALID);
  });

  it("can divide an xs:any over several, and join them", () => {
    const [x, y] = ['namespace="urn:x"', 'namespace="urn:y"'];
    const both = 'namespace="urn:x urn:y"';
    const two = (occurs: string): string => any(`${x} ${occurs}`) + any(`${y} ${occurs}`);
    expect(faults(all(any(`${both} maxOccurs="4"`)), all(two('maxOccurs="2"')))).toEqual([]);
    expect(faults(all(any(`${both} maxOccurs="3"`)), all(two('maxOccurs="2"')))).toEqual(INVALID);
    const optional = 'minOccurs="0" maxOccurs="2"';
    expect(faults(all(two(optional)), sequence(any(`${both} ${optional}`)))).toEqual([]);
    expect(faults(all(two(optional)), sequence(any(`${both} maxOccurs="3"`)))).toEqual(INVALID);
  });
});

describe("how a restriction validates a child", () => {
  const INT = 'type="xs:int"';

  it.each([
    ["another type", INT, 'type="xs:string"', INVALID],
    ["a narrower type", INT, 'type="xs:short"', []],
    ["nillable", INT, `${INT} nillable="true"`, INVALID],
    ["no fixed value", `${INT} fixed="1"`, INT, INVALID],
    ["the same fixed value", `${INT} fixed="1"`, `${INT} fixed="01"`, []],
    ["less that is blocked", `${INT} block="extension"`, INT, INVALID],
  ])("compares the declarations: %s", (_, base, own, expected) => {
    // The choices have another order, so the table of 1.0 would reject both
    const content = (attributes: string): string[] => [e("a", attributes), e("b")];
    expect(faults(choice(content(base).join("")), choice(content(own).reverse().join("")))).toEqual(
      expected,
    );
  });

  it("compares the identity constraints", () => {
    const withKey = `<xs:element name="a"><xs:complexType>${sequence(e("k", MANY))}</xs:complexType>
      <xs:unique name="u"><xs:selector xpath="k"/><xs:field xpath="."/></xs:unique></xs:element>`;
    expect(faults(sequence(withKey), sequence(e("a")))).toEqual(INVALID);
  });

  it.each([
    ["skip", "lax", []],
    ["lax", "strict", []],
    ["lax", "skip", INVALID],
    ["strict", "lax", INVALID],
  ])("compares processContents: %s by %s gives %j", (base, own, expected) => {
    const wildcard = (processContents: string): string =>
      sequence(any(`namespace="urn:x" processContents="${processContents}"`));
    expect(faults(wildcard(base), wildcard(own))).toEqual(expected);
  });

  it("compares with the global declaration that an xs:any finds", () => {
    const more = e("a", INT);
    const own = sequence(e("a", 'type="xs:string"'));
    expect(faults(sequence(any()), own, { more })).toEqual(INVALID);
    expect(faults(sequence(any('processContents="skip"')), own, { more })).toEqual([]);
    expect(faults(sequence(any()), own)).toEqual([]);
  });

  it("compares the types of elements with one name, also where an xs:any of the base accepts it", () => {
    const base = sequence(e("b") + any('processContents="skip"') + e("a", INT));
    const own = (type: string): string => sequence(e("b") + e("a", type) + e("a", type));
    expect(faults(base, own(INT))).toEqual([]);
    expect(faults(base, own('type="xs:string"'))).toEqual(INVALID);
  });
});

describe("a restriction with open content", () => {
  const SKIP = 'processContents="skip"';

  it("may have an element that only the open content of the base accepts", () => {
    const own = sequence(e("x") + e("a"));
    expect(faults(open("interleave", SKIP) + sequence(e("a")), own)).toEqual([]);
    expect(faults(open("suffix", SKIP) + sequence(e("a")), own)).toEqual(INVALID);
    expect(faults(open("suffix", SKIP) + sequence(e("a")), sequence(e("a") + e("x")))).toEqual([]);
  });

  it("cannot accept an element in it that the base declares otherwise", () => {
    const base = open("interleave", SKIP) + sequence(e("a") + e("b", OPTIONAL));
    expect(faults(base, open("interleave", SKIP) + sequence(e("a")))).toEqual(INVALID);
    const own = open("interleave", `${SKIP} notQName="b"`) + sequence(e("a"));
    expect(faults(base, own)).toEqual([]);
  });

  it("may have it at the end only", () => {
    const [anywhere, atEnd] = ["interleave", "suffix"].map(
      (mode) => open(mode, SKIP) + all(e("a") + e("b")),
    );
    expect(faults(anywhere, atEnd)).toEqual([]);
    expect(faults(atEnd, anywhere)).toEqual(INVALID);
  });
});

describe("the size of a comparison", () => {
  const HUGE = 'maxOccurs="9999999"';

  it("does not grow with maxOccurs", () => {
    expect(faults(sequence(any(MANY) + e("z")), sequence(e("a", HUGE) + e("z")))).toEqual([]);
    const one = (occurs: string): string => sequence(e("a", occurs) + any());
    expect(faults(one(HUGE), one(HUGE))).toEqual([]);
    expect(faults(one(HUGE), one('maxOccurs="99999999"'))).toEqual(INVALID);
  });

  it("does not double with each element of an xs:all", () => {
    const elements = times(40, OPTIONAL);
    const extra = any(`${MANY} processContents="skip" namespace="##other"`);
    expect(faults(all(elements), sequence(elements))).toEqual([]);
    expect(faults(all(elements + extra), all(elements + extra))).toEqual([]);
    expect(faults(all(elements + extra), sequence(elements + extra))).toEqual([]);
    expect(faults(choice(elements, MANY), all(elements))).toEqual([]);
  });

  // Works until the limit on purpose, which on a busy computer can take more than the 5 seconds of vitest
  it("reports what is too large, unless the table of 1.0 accepts it", { timeout: 30_000 }, () => {
    const rounds = (content: string): string =>
      sequence(content, 'minOccurs="0" maxOccurs="99999"');
    const elements = times(8, OPTIONAL);
    expect(faults(rounds(elements), rounds(elements))).toEqual([]);
    const withAny = rounds(elements + any('namespace="##other" minOccurs="0"'));
    expect(faults(withAny, withAny)).toEqual(INVALID);
  });
});

describe("an extension of simple content by xs:complexContent", () => {
  it("is a mistake in 1.1 only", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:complexType name="Base"><xs:simpleContent><xs:extension base="xs:string"/></xs:simpleContent></xs:complexType>
      <xs:element name="root"><xs:complexType><xs:complexContent>
        <xs:extension base="Base"><xs:attribute name="n"/></xs:extension>
      </xs:complexContent></xs:complexType></xs:element>
    </xs:schema>`;
    const codes = (xsdVersion: "1.0" | "1.1"): string[] =>
      new Checkr({ xsdVersion }).validate("<root/>", xsd).errors.map(({ code }) => code);
    expect(codes("1.1")).toEqual(INVALID);
    expect(codes("1.0")).toEqual([]);
  });
});
