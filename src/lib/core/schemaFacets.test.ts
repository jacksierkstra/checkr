import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

/** The offending text in each SCHEMA_INVALID error; any other code stays visible. */
const mistakes = (body: string): unknown[] =>
  new Checkr()
    .validate(
      "<r/>",
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${body}<xs:element name="r"/></xs:schema>`,
    )
    .errors.map(({ code, actual }) => (code === "SCHEMA_INVALID" ? actual : code));

/** `minLength=1 fixed` stands for `<xs:minLength value="1" fixed="true"/>`; an underscore for a space. */
const facets = (text: string): string =>
  (text.match(/\w+=\S*( fixed)?/g) ?? [])
    .map((facet) => {
      const [, name, value, fixed] = /^(\w+)=(\S*)( fixed)?$/.exec(facet)!;
      return `<xs:${name} value="${value.replace(/_/g, " ")}" ${fixed ? 'fixed="true"' : ""}/>`;
    })
    .join("");

const simple = (name: string, base: string, own: string): string =>
  `<xs:simpleType name="${name}"><xs:restriction base="${base}">${facets(own)}</xs:restriction></xs:simpleType>`;

describe("the facets of one step", () => {
  it.each([
    ["xs:int", "minInclusive=5 maxInclusive=3", "3"],
    ["xs:int", "minInclusive=5 maxExclusive=5", "5"],
    ["xs:int", "minInclusive=5 minExclusive=5", "5"],
    ["xs:string", "length=-1", "-1"],
    ["xs:string", "fractionDigits=2", "fractionDigits"],
    ["xs:string", "minLength=3 maxLength=2", "2"],
    ["xs:string", "length=3 minLength=2", "2"],
    ["xs:string", "maxLength=3 maxLength=3", "3"],
    ["xs:boolean", "enumeration=true", "enumeration"],
    ["xs:anySimpleType", "minInclusive=1", "xs:anySimpleType"],
    ["xs:int", "maxInclusive=many", "many"],
    ["xs:byte", "maxInclusive=128", "128"],
    ["xs:byte", "enumeration=1 enumeration=x", "x"],
    ["xs:positiveInteger", "maxExclusive=1", "1"],
    ["xs:integer", "fractionDigits=1", "1"],
    ["xs:decimal", "totalDigits=2 fractionDigits=3", "3"],
    ["xs:token", "whiteSpace=preserve", "preserve"],
    ["xs:NMTOKENS", "length=0", "0"],
    ["xs:NMTOKENS", "minInclusive=1", "minInclusive"],
    ["xs:decimal", "minInclusive=9007199254740993.2 maxInclusive=9007199254740993.1"],
    ["xs:float", "minInclusive=INF maxInclusive=1e3", "1e3"],
    ["xs:date", "minInclusive=2026-02-01 maxInclusive=2026-01-31", "2026-01-31"],
    ["xs:date", "enumeration=2026-02-30", "2026-02-30"],
    [
      "xs:dateTime",
      "minInclusive=2026-01-01T12:00:00Z maxInclusive=2026-01-01T12:30:00+01:00",
      "2026-01-01T12:30:00+01:00",
    ],
    ["xs:time", "minInclusive=12:00:00 maxInclusive=11:59:59.5", "11:59:59.5"],
    ["xs:gMonthDay", "minInclusive=--03-01 maxInclusive=--02-29", "--02-29"],
    ["xs:gDay", "minInclusive=---05 maxInclusive=---04", "---04"],
    ["xs:gYear", "minInclusive=-0100 maxInclusive=-0200", "-0200"],
    ["xs:duration", "minInclusive=P1Y maxInclusive=P11M", "P11M"],
  ])("rejects %s with %s", (base, own, actual = "9007199254740993.1") => {
    expect(mistakes(simple("t", base, own))).toEqual([actual]);
  });

  it.each([
    ["xs:int", "minInclusive=3 maxInclusive=3"],
    ["xs:int", "minExclusive=3 maxExclusive=3"],
    ["xs:int", "enumeration=_1_ enumeration=+2"],
    ["xs:string", "length=0"],
    ["xs:string", "maxLength=2 enumeration=long pattern=a pattern=b"],
    ["xs:NMTOKENS", "minLength=1 length=2 enumeration=a_b"],
    ["xs:float", "minInclusive=-INF maxInclusive=INF"],
    // Not certain: months differ in length, and a time without a timezone can be in any
    ["xs:duration", "minInclusive=P1M maxInclusive=P30D"],
    ["xs:dateTime", "minInclusive=2026-01-01T12:00:00 maxInclusive=2026-01-01T11:00:00Z"],
    ["xs:gYearMonth", "minInclusive=2026-01 maxInclusive=2026-02-05:00"],
  ])("accepts %s with %s", (base, own) => {
    expect(mistakes(simple("t", base, own))).toEqual([]);
  });
});

describe("the facets of a type and its base", () => {
  it.each([
    ["xs:int", "maxInclusive=5", "maxInclusive=6", "6"],
    ["xs:int", "maxExclusive=5", "maxInclusive=5", "5"],
    ["xs:int", "minInclusive=5", "maxInclusive=4", "4"],
    ["xs:int", "minExclusive=5", "maxExclusive=5", "5"],
    ["xs:string", "length=5", "length=4", "4"],
    ["xs:string", "minLength=2", "minLength=1", "1"],
    ["xs:string", "length=5", "maxLength=4", "4"],
    ["xs:string", "whiteSpace=collapse", "whiteSpace=replace", "replace"],
    ["xs:decimal", "totalDigits=3", "totalDigits=4", "4"],
    ["xs:string", "maxLength=5 fixed", "maxLength=4", "4"],
    ["xs:string", "enumeration=a", "enumeration=b", "b"],
    ["xs:string", "pattern=[ab]", "enumeration=c", "c"],
    ["xs:string", "maxLength=2", "enumeration=long", "long"],
    ["xs:decimal", "fractionDigits=1", "enumeration=1.25", "1.25"],
    ["xs:decimal", "totalDigits=2", "enumeration=125", "125"],
    ["xs:int", "minExclusive=1 maxExclusive=9", "enumeration=1 enumeration=2 enumeration=9", "1,9"],
  ])("rejects, on %s with %s, %s", (builtin, base, own, actual) => {
    const found = mistakes(simple("t", "base", own) + simple("base", builtin, base));
    expect(found.join()).toBe(actual);
  });

  it.each([
    ["xs:int", "maxInclusive=5", "maxInclusive=5 minExclusive=1"],
    ["xs:int", "maxExclusive=5", "maxExclusive=5"],
    ["xs:string", "length=5", "maxLength=5"],
    ["xs:string", "minLength=2", "minLength=2 length=5"],
    ["xs:string", "maxLength=5 fixed", "maxLength=05"],
    ["xs:decimal", "enumeration=1.0", "enumeration=01"],
    ["xs:float", "enumeration=0.1", "enumeration=1e-1"],
    ["xs:hexBinary", "enumeration=0a", "enumeration=0A"],
    ["xs:base64Binary", "enumeration=AAAA", "enumeration=AA_AA"],
    ["xs:NMTOKENS", "enumeration=a_b", "enumeration=a__b"],
  ])("accepts, on %s with %s, %s", (builtin, base, own) => {
    expect(mistakes(simple("base", builtin, base) + simple("t", "base", own))).toEqual([]);
  });

  it("checks a list by its items and a union by its members", () => {
    const types =
      '<xs:simpleType name="ints"><xs:list itemType="xs:int"/></xs:simpleType>' +
      '<xs:simpleType name="any"><xs:union memberTypes="xs:int xs:boolean"/></xs:simpleType>';
    const own = "enumeration=1_2 enumeration=x maxLength=1";
    expect(mistakes(types + simple("t", "ints", own))).toEqual(["x"]);
    const onUnion = "enumeration=true enumeration=1 enumeration=x maxLength=1";
    expect(mistakes(types + simple("u", "any", onUnion))).toEqual(["x", "maxLength"]);
    const same = simple("v", "any", "enumeration=1") + simple("w", "v", "enumeration=01");
    expect(mistakes(types + same)).toEqual([]);
  });

  it("checks simple content, against an inline type when there is one", () => {
    const content = (inner: string) =>
      `<xs:complexType name="t"><xs:simpleContent>${inner}</xs:simpleContent></xs:complexType>`;
    const base =
      simple("s", "xs:int", "maxInclusive=9") +
      '<xs:complexType name="b"><xs:simpleContent><xs:extension base="s"/></xs:simpleContent></xs:complexType>';
    const restriction = (inline: string, own: string) =>
      base + content(`<xs:restriction base="b">${inline}${facets(own)}</xs:restriction>`);
    expect(mistakes(restriction("", "maxInclusive=10"))).toEqual(["10"]);
    const inline = `<xs:simpleType><xs:restriction base="s">${facets("maxInclusive=5")}</xs:restriction></xs:simpleType>`;
    expect(mistakes(restriction(inline, "maxInclusive=6"))).toEqual(["6"]);
  });

  it("skips a base type that is not loaded", () => {
    const base = '<xs:import namespace="urn:o"/><xs:simpleType name="t">';
    const own = `<xs:restriction xmlns:o="urn:o" base="o:t">${facets("length=1 totalDigits=2")}</xs:restriction>`;
    expect(mistakes(`${base}${own}</xs:simpleType>`)).toEqual([]);
  });

  it("does not hang on a type that is made of itself", () => {
    const union = '<xs:simpleType name="u"><xs:union memberTypes="u xs:int"/></xs:simpleType>';
    const mistakesOf = () => mistakes(union + simple("t", "u", "enumeration=1 maxLength=1"));
    expect(mistakesOf()).toEqual(["maxLength"]);
  });
});
