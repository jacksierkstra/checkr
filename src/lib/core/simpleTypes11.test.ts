import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

const VERSIONS: XsdVersion[] = ["1.0", "1.1"];

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;

const codesOf = (xsdVersion: XsdVersion, xml: string, xsd: string): string[] =>
  new Checkr({ xsdVersion }).validate(xml, xsd).errors.map(({ code }) => code);

/** The codes of 1.0, then those of 1.1. */
const perVersion = (xml: string, xsd: string): string[][] =>
  VERSIONS.map((version) => codesOf(version, xml, xsd));

const named = (name: string, content: string, attributes = ""): string =>
  `<xs:simpleType name="${name}" ${attributes}>${content}</xs:simpleType>`;
const restriction = (base: string, facets = ""): string =>
  `<xs:restriction base="${base}">${facets}</xs:restriction>`;
const facet = (name: string, value: string, attributes = ""): string =>
  `<xs:${name} value="${value}" ${attributes}/>`;
const union = (members: string): string => `<xs:union memberTypes="${members}"/>`;

/** A schema in which the element r has the type t. */
const withType = (content: string, more = ""): string =>
  schema(`<xs:element name="r" type="t"/>${named("t", content)}${more}`);

const INVALID = ["SCHEMA_INVALID"];
const MISMATCH = ["TYPE_MISMATCH"];

describe("the built-in types of XSD 1.1", () => {
  it.each([
    ["dateTimeStamp", "2027-01-01T12:00:00Z", true],
    ["dateTimeStamp", "0000-02-29T24:00:00-05:00", true],
    ["dateTimeStamp", "2027-01-01T12:00:00", false],
    ["yearMonthDuration", "-P1Y2M", true],
    ["yearMonthDuration", "P1Y2M3D", false],
    ["yearMonthDuration", "P1YT1M", false],
    ["dayTimeDuration", "P1DT2H3M4.5S", true],
    ["dayTimeDuration", "PT3M", true],
    ["dayTimeDuration", "P3M", false],
    ["dayTimeDuration", "P1M1D", false],
    ["dayTimeDuration", "P1Y", false],
    ["anyAtomicType", " any thing ", true],
    ["error", "", false],
  ])("checks an xs:%s of '%s'", (type, value, isValid) => {
    const xsd = schema(`<xs:element name="r" type="xs:${type}"/>`);
    expect(perVersion(`<r>${value}</r>`, xsd)).toEqual([INVALID, isValid ? [] : MISMATCH]);
  });

  const typed = (type: string, value: string): string =>
    `<r xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="xs:${type}">${value}</r>`;

  it.each([
    ["dateTime", "dateTimeStamp", "2027-01-01T12:00:00Z", []],
    ["dateTime", "dateTimeStamp", "2027-01-01T12:00:00", MISMATCH],
    ["duration", "dayTimeDuration", "P1D", []],
    ["anySimpleType", "anyAtomicType", "a", []],
    ["anySimpleType", "NMTOKENS", "a b", []],
  ])("takes an xs:%s with an xsi:type of xs:%s", (declared, type, value, codes) => {
    const xsd = schema(`<xs:element name="r" type="xs:${declared}"/>`);
    expect(perVersion(typed(type, value), xsd)).toEqual(
      type === "NMTOKENS" ? [[], codes] : [MISMATCH, codes],
    );
  });

  it("derives atomic types, but not lists, from xs:anyAtomicType", () => {
    const xsd = schema('<xs:element name="r" type="xs:anyAtomicType"/>');
    expect(codesOf("1.1", typed("int", "1"), xsd)).toEqual([]);
    expect(codesOf("1.1", typed("int", "a"), xsd)).toEqual(MISMATCH);
    expect(codesOf("1.1", typed("NMTOKENS", "a b"), xsd)).toEqual(MISMATCH);
  });

  it("compares durations of a derived type by value", () => {
    const xsd = withType(restriction("xs:dayTimeDuration", facet("maxInclusive", "P1D")));
    expect(codesOf("1.1", "<r>PT24H</r>", xsd)).toEqual([]);
    expect(codesOf("1.1", "<r>PT25H</r>", xsd)).toEqual(["RANGE_VIOLATION"]);
  });

  it("knows the new names in vc:typeAvailable and vc:facetAvailable", () => {
    const conditional = (condition: string): string =>
      schema(
        `<xs:element name="r" type="xs:int" ${condition}/>`,
        'xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning"',
      );
    for (const condition of ["typeAvailable='xs:error'", "facetAvailable='xs:explicitTimezone'"])
      expect(perVersion("<r>1</r>", conditional(`vc:${condition}`))).toEqual([
        ["UNEXPECTED_ELEMENT"],
        [],
      ]);
  });
});

describe("the facet explicitTimezone", () => {
  const timezone = (value: string, attributes = ""): string =>
    facet("explicitTimezone", value, attributes);

  it.each([
    ["required", "date", "2027-01-01Z", []],
    ["required", "date", "2027-01-01", MISMATCH],
    ["prohibited", "time", "12:00:00", []],
    ["prohibited", "time", "12:00:00+01:00", MISMATCH],
    ["optional", "gYear", "-2027", []],
    ["required", "gYear", "-2027", MISMATCH],
    ["required", "gMonthDay", "--02-29-14:00", []],
  ])("with %s on an xs:%s judges %s", (value, base, text, codes) => {
    const xsd = withType(restriction(`xs:${base}`, timezone(value)));
    expect(perVersion(`<r>${text}</r>`, xsd)).toEqual([INVALID, codes]);
  });

  it("gives ATTRIBUTE_INVALID on an attribute", () => {
    const type = named("t", restriction("xs:date", timezone("required")));
    const element =
      '<xs:element name="r"><xs:complexType><xs:attribute name="a" type="t"/></xs:complexType></xs:element>';
    expect(codesOf("1.1", '<r a="2027-01-01"/>', schema(element + type))).toEqual([
      "ATTRIBUTE_INVALID",
    ]);
  });

  it.each([
    ["optional", "required", true],
    ["optional", "prohibited", true],
    ["required", "required", true],
    ["required", "optional", false],
    ["required", "prohibited", false],
    ["prohibited", "required", false],
  ])("may change from %s to %s: %s", (base, own, isAllowed) => {
    const xsd = withType(
      restriction("b", timezone(own)),
      named("b", restriction("xs:time", timezone(base))),
    );
    const value = own === "required" ? "12:00:00Z" : "12:00:00";
    expect(codesOf("1.1", `<r>${value}</r>`, xsd)).toEqual(isAllowed ? [] : INVALID);
  });

  it.each([
    ["a fixed value changes", "b", timezone("required")],
    ["the value is unknown", "xs:date", timezone("maybe")],
    ["it is there twice", "xs:date", timezone("required") + timezone("required")],
    ["the base has no timezones", "xs:duration", timezone("required")],
    ["xs:dateTimeStamp would lose its timezone", "xs:dateTimeStamp", timezone("optional")],
  ])("is a mistake when %s", (_, base, facets) => {
    const fixed = named("b", restriction("xs:date", timezone("optional", 'fixed="true"')));
    expect(codesOf("1.1", "<r/>", withType(restriction(base, facets), fixed))).toEqual(INVALID);
  });

  it("is not called unsupported in 1.1 where it does not belong", () => {
    const xsd = withType(`<xs:list itemType="xs:date">${timezone("required")}</xs:list>`);
    const [error] = new Checkr({ xsdVersion: "1.1" }).validate("<r/>", xsd).errors;
    expect(error.code).toBe("SCHEMA_INVALID");
    expect(error.message).not.toContain("does not support");
  });
});

describe("values that differ in XSD 1.1", () => {
  it.each([
    ["double", "+INF"],
    ["float", "+INF"],
    ["date", "0000-02-29"],
    ["gYear", "-0000"],
    ["gYearMonth", "0000-01"],
    ["anyURI", "%"],
    ["anyURI", ":a"],
  ])("accepts an xs:%s of %s", (type, value) => {
    const xsd = schema(`<xs:element name="r" type="xs:${type}"/>`);
    expect(perVersion(`<r>${value}</r>`, xsd)).toEqual([MISMATCH, []]);
  });

  it("accepts a limit in the year 0000, which 1.0 rejects", () => {
    const xsd = withType(
      restriction("xs:dateTime", '<xs:minInclusive value="0000-01-01T12:00:00"/>'),
    );
    expect(perVersion("<r>0000-01-01T13:00:00</r>", xsd)).toEqual([INVALID, []]);
    expect(codesOf("1.1", "<r>-0001-12-31T13:00:00</r>", xsd)).toEqual(["RANGE_VIOLATION"]);
  });

  it.each([
    ["-0004-02-29", []],
    ["-0005-02-29", MISMATCH],
  ])("has leap years before the common era: %s", (value, codes) => {
    const xsd = schema('<xs:element name="r" type="xs:date"/>');
    expect(codesOf("1.1", `<r>${value}</r>`, xsd)).toEqual(codes);
  });

  it("counts the year 0000 between -0001 and 0001", () => {
    const xsd = withType(restriction("xs:dateTime", facet("enumeration", "0001-01-01T00:00:00Z")));
    expect(codesOf("1.1", "<r>0000-12-31T24:00:00Z</r>", xsd)).toEqual([]);
    expect(codesOf("1.1", "<r>-0001-12-31T24:00:00Z</r>", xsd)).toEqual(MISMATCH);
  });

  const unique = (type: string): string =>
    schema(
      `<xs:element name="r">
        <xs:complexType><xs:sequence><xs:element name="v" type="xs:${type}" maxOccurs="9"/></xs:sequence></xs:complexType>
        <xs:unique name="u"><xs:selector xpath="v"/><xs:field xpath="."/></xs:unique>
      </xs:element>`,
    );

  it("takes an xs:time of 24:00:00 for 00:00:00, in a facet and in a key", () => {
    const xsd = withType(restriction("xs:time", facet("maxInclusive", "01:00:00")));
    expect(perVersion("<r>24:00:00</r>", xsd)).toEqual([["RANGE_VIOLATION"], []]);
    expect(perVersion("<r><v>24:00:00Z</v><v>00:00:00Z</v></r>", unique("time"))).toEqual([
      [],
      ["UNIQUENESS_VIOLATION"],
    ]);
  });

  it.each([
    ["0", "-0"],
    ["NaN", "NaN"],
    ["INF", "+INF"],
  ])("takes %s and %s for the same value", (first, second) => {
    const xsd = withType(restriction("xs:double", facet("enumeration", first)));
    expect(codesOf("1.1", `<r>${second}</r>`, xsd)).toEqual([]);
    const xml = `<r><v>${first}</v><v>${second}</v></r>`;
    expect(codesOf("1.1", xml, unique("double"))).toEqual(["UNIQUENESS_VIOLATION"]);
  });

  it("has no value within a limit of NaN, while 1.0 accepts NaN itself", () => {
    const xsd = withType(restriction("xs:double", facet("minInclusive", "NaN")));
    expect(perVersion("<r>NaN</r>", xsd)).toEqual([[], ["RANGE_VIOLATION"]]);
  });
});

describe("unions in XSD 1.1", () => {
  it.each([
    ["itself", union("xs:int t"), ""],
    ["a union with it as a member", union("xs:int u"), named("u", union("t"))],
    ["a type derived from it", union("xs:int u"), named("u", restriction("t"))],
    ["a list of it", union("u"), named("u", '<xs:list itemType="t"/>')],
  ])("cannot contain %s", (_, content, more) => {
    expect(codesOf("1.1", "<r>1</r>", withType(content, more))).toContain("SCHEMA_INVALID");
  });

  it("may contain themselves in 1.0", () => {
    expect(codesOf("1.0", "<r>1</r>", withType(union("xs:int t")))).toEqual([]);
  });

  it("need a member type when they are written down", () => {
    expect(perVersion("<r/>", withType("<xs:union/>"))).toEqual([INVALID, INVALID]);
  });

  it("do not give a type its place through a member with facets", () => {
    const xsd = withType(
      union("m xs:time"),
      named(
        "m",
        `<xs:restriction><xs:simpleType>${union("xs:date xs:dateTime")}</xs:simpleType>${facet("pattern", ".*Z")}</xs:restriction>`,
      ),
    );
    const xml =
      '<r xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="xs:date">2027-01-01Z</r>';
    expect(perVersion(xml, xsd)).toEqual([[], MISMATCH]);
  });

  it("accept no value by xs:NOTATION itself", () => {
    const xsd = withType(union("xs:int xs:NOTATION"));
    expect(perVersion("<r>gif</r>", xsd)).toEqual([[], MISMATCH]);
    expect(codesOf("1.1", "<r>1</r>", xsd)).toEqual([]);
  });
});

describe("derivation in XSD 1.1", () => {
  it.each([
    ["a member", union("xs:int xs:anySimpleType")],
    ["an item", '<xs:list itemType="xs:anySimpleType"/>'],
  ])("does not allow xs:anySimpleType as %s type", (_, content) => {
    expect(perVersion("<r>1</r>", withType(content))).toEqual([[], INVALID]);
  });

  it.each(["anyAtomicType", "error"])("does not allow xs:%s as a part or base", (type) => {
    const contents = [
      restriction(`xs:${type}`),
      union(`xs:${type}`),
      `<xs:list itemType="xs:${type}"/>`,
    ];
    for (const content of contents)
      expect(codesOf("1.1", "<r/>", withType(content))).toEqual(INVALID);
  });

  const simpleContent = (name: string, derivation: string): string =>
    `<xs:complexType name="${name}"><xs:simpleContent>${derivation}</xs:simpleContent></xs:complexType>`;
  const extension = (base: string): string => `<xs:extension base="${base}"/>`;

  it("does not allow simple content to restrict xs:anySimpleType, unless it gives a type", () => {
    const restricted = (inline: string): string =>
      schema(
        `<xs:element name="r" type="t"/>${simpleContent("b", extension("xs:anySimpleType"))}` +
          simpleContent("t", restriction("b", inline)),
      );
    expect(perVersion("<r>1</r>", restricted(""))).toEqual([[], INVALID]);
    const inline = `<xs:simpleType>${restriction("xs:int")}</xs:simpleType>`;
    expect(perVersion("<r>1</r>", restricted(inline))).toEqual([[], []]);
  });

  it("does not extend xs:error", () => {
    expect(codesOf("1.1", "<r/>", schema(simpleContent("c", extension("xs:error"))))).toEqual(
      INVALID,
    );
  });

  it('allows final="extension" on a simple type, and applies it', () => {
    const type = named("t", restriction("xs:int"), 'final="extension"');
    const element = '<xs:element name="r" type="t"/>';
    expect(perVersion("<r>1</r>", schema(element + type))).toEqual([INVALID, []]);
    const extended = schema(element + type + simpleContent("c", extension("t")));
    expect(codesOf("1.1", "<r>1</r>", extended)).toEqual(INVALID);
  });

  it("has no types in the namespace XMLSchema-datatypes", () => {
    const xsd = schema(
      '<xs:element name="r" type="d:int"/>',
      'xmlns:d="http://www.w3.org/2001/XMLSchema-datatypes"',
    );
    expect(perVersion("<r>1</r>", xsd)).toEqual([[], INVALID]);
  });
});

describe("a list of one item", () => {
  // "1" belongs to the list and "01" to xs:int
  const DIGITS =
    named("ints", '<xs:list itemType="xs:int"/>') +
    named("digits", restriction("ints", facet("pattern", "[0-9]( [0-9])*")));
  const either = union("digits xs:int");

  it("is the same value as that item in an enumeration of 1.1", () => {
    const xsd = withType(restriction("u", facet("enumeration", "1")), DIGITS + named("u", either));
    expect(perVersion("<r>01</r>", xsd)).toEqual([MISMATCH, []]);
    expect(perVersion("<r>02</r>", xsd)).toEqual([MISMATCH, MISMATCH]);
    expect(perVersion("<r>1 1</r>", xsd)).toEqual([MISMATCH, MISMATCH]);
  });

  it("is the same value as that item as a fixed value of 1.1", () => {
    const xsd = schema(`<xs:element name="r" type="u" fixed="1"/>${DIGITS}${named("u", either)}`);
    const [[before], after] = perVersion("<r>01</r>", xsd);
    expect([before, after]).toEqual([expect.any(String), []]);
    expect(perVersion("<r>1</r>", xsd)).toEqual([[], []]);
  });

  it("is so through a union in the list and in the union", () => {
    const xsd = withType(
      restriction("outer", facet("enumeration", "1")),
      DIGITS + named("u", either) + named("outer", union("u xs:boolean")),
    );
    expect(codesOf("1.1", "<r>01</r>", xsd)).toEqual([]);
  });
});
