import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;

const errorsOf = (xml: string, xsd: string, xsdVersion: "1.0" | "1.1" = "1.1") =>
  new Checkr({ xsdVersion }).validate(xml, xsd).errors;

const codesOf = (xml: string, xsd: string): string[] => errorsOf(xml, xsd).map(({ code }) => code);

const FAILED = ["ASSERTION_FAILED"];

/** An element `r` with this content in its complex type. */
const complex = (content: string, more = "", attributes?: string): string =>
  schema(
    `<xs:element name="r"><xs:complexType>${content}</xs:complexType></xs:element>${more}`,
    attributes,
  );

/** An element `r` with these facets on a simple type. */
const simple = (base: string, facets: string, more = ""): string =>
  schema(
    `<xs:element name="r"><xs:simpleType><xs:restriction base="${base}">${facets}</xs:restriction></xs:simpleType></xs:element>${more}`,
  );

const assertion = (test: string): string => `<xs:assertion test="${test}"/>`;
const assert = (test: string): string => `<xs:assert test="${test}"/>`;

const MIN_MAX =
  '<xs:attribute name="min" type="xs:integer"/><xs:attribute name="max" type="xs:integer" default="100"/>';

describe("xs:assert", () => {
  const range = complex(MIN_MAX + assert("@min le @max"));

  it("compares attributes by their types, with defaults", () => {
    expect(codesOf('<r min="9" max="10"/>', range)).toEqual([]);
    expect(codesOf('<r min="99"/>', range)).toEqual([]);
    expect(codesOf('<r min="101"/>', range)).toEqual(FAILED);
    expect(errorsOf('<r min="10" max="9"/>', range)).toMatchObject([
      { code: "ASSERTION_FAILED", element: "r", expected: "@min le @max" },
    ]);
  });

  it("is still a mistake in XSD 1.0", () => {
    for (const xsd of [range, simple("xs:integer", assertion("$value gt 0"))])
      expect(errorsOf("<r>1</r>", xsd, "1.0").map(({ code }) => code)).toEqual(["SCHEMA_INVALID"]);
  });

  it("applies with those of the base type, also through an xsi:type", () => {
    const types = (method: string) => `
      <xs:complexType name="base">${MIN_MAX}${assert("@min le @max")}</xs:complexType>
      <xs:complexType name="sub"><xs:complexContent>
        <xs:${method} base="base">${assert("@min gt 0")}</xs:${method}>
      </xs:complexContent></xs:complexType>`;
    for (const method of ["extension", "restriction"]) {
      const xsd = schema(`<xs:element name="r" type="base"/>${types(method)}`);
      const typed = (attributes: string) =>
        `<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="sub" ${attributes}/>`;
      expect(codesOf('<r min="0"/>', xsd)).toEqual([]);
      expect(codesOf(typed('min="1"'), xsd)).toEqual([]);
      expect(errorsOf(typed('min="0" max="-1"'), xsd).map(({ expected }) => expected)).toEqual([
        "@min le @max",
        "@min gt 0",
      ]);
    }
  });

  it("sees nothing outside the element", () => {
    const inner = `<xs:element name="e"><xs:complexType>${assert("empty(..) and empty(preceding::*)")}</xs:complexType></xs:element>`;
    const xsd = complex(
      `<xs:sequence><xs:element name="a" minOccurs="0"/>${inner}</xs:sequence>${assert("exists(e/..) and exists(e/preceding::a)")}`,
    );
    expect(codesOf("<r><a/><e/></r>", xsd)).toEqual([]);
    expect(codesOf("<r><e/></r>", xsd)).toEqual(FAILED);
  });

  it("gives types to what is in the element, but not to the element itself", () => {
    const content = `<xs:sequence>
        <xs:element name="d" type="xs:date" default="2020-01-01"/>
        <xs:element name="l"><xs:simpleType><xs:list itemType="xs:int"/></xs:simpleType></xs:element>
        <xs:element name="u" type="u" nillable="true"/>
        <xs:element name="c"><xs:complexType><xs:sequence><xs:element name="x"/></xs:sequence></xs:complexType></xs:element>
        <xs:element name="z"><xs:complexType/></xs:element>
        <xs:any processContents="skip"/>
      </xs:sequence>`;
    const union = `<xs:simpleType name="u"><xs:union memberTypes="xs:int xs:boolean"/></xs:simpleType>`;
    const xml = (u = "<u> true </u>") =>
      `<r><d/><l> 1 2 </l>${u}<c> <x>1</x> </c><z/><other a="1">3</other></r>`;
    const holds = (test: string, u?: string) =>
      codesOf(xml(u), complex(content + assert(test), union));
    for (const test of [
      "data(.) instance of xs:untypedAtomic",
      ". instance of element(r, xs:anyType)",
      "data(d) instance of xs:date and string(d) = '2020-01-01' and d/text() = '2020-01-01'",
      "d instance of element(d, xs:date)",
      "count(data(l)) = 2 and sum(l) = 3 and l instance of element(l, xs:anySimpleType)",
      "data(u) instance of xs:boolean and string(u) = 'true'",
      "u instance of element(u, xs:boolean)",
      "count(c/node()) = 1 and c instance of element(c, xs:anyType)",
      "empty(data(z))",
      "data(other) instance of xs:untypedAtomic and other instance of element(other, xs:untyped)",
      "data(other/@a) instance of xs:untypedAtomic and other/@a = 1",
    ])
      expect([test, holds(test)]).toEqual([test, []]);
    expect(holds("data(c) = 1")).toEqual(FAILED); // Only elements in it, so no value
    const nil = '<u xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/>';
    expect(holds("empty(data(u)) and not(u instance of element(u, xs:int))", nil)).toEqual([]);
  });

  it("does not see comments and processing instructions", () => {
    const xsd = complex(assert("count(node()) = 1 and text() = 'ab'")).replace(
      "<xs:complexType>",
      '<xs:complexType mixed="true">',
    );
    expect(codesOf("<r>a<!-- c --><?p?><![CDATA[b]]></r>", xsd)).toEqual([]);
  });

  it("knows the namespaces of the document", () => {
    const xsd = complex(
      `<xs:attribute name="q" type="xs:QName"/>${assert("@q eq xs:QName('p:a') and in-scope-prefixes(.) = 'o' and not(in-scope-prefixes(.) = '')")}`,
      "",
      'xmlns:p="urn:p"',
    );
    expect(codesOf('<r xmlns:o="urn:p" xmlns="" q="o:a"/>', xsd)).toEqual([]);
    expect(codesOf('<r xmlns:o="urn:o" q="o:a"/>', xsd)).toEqual(FAILED);
  });

  it("gives $value for simple content only", () => {
    const content = (test: string) =>
      schema(`<xs:element name="r" nillable="true"><xs:complexType><xs:simpleContent>
        <xs:extension base="xs:int"><xs:attribute name="a" type="xs:int"/>${assert(test)}</xs:extension>
      </xs:simpleContent></xs:complexType></xs:element>`);
    expect(codesOf('<r a="1"> 2 </r>', content("$value gt @a"))).toEqual([]);
    expect(codesOf('<r a="2">2</r>', content("$value gt @a"))).toEqual(FAILED);
    expect(codesOf("<r>x</r>", content("empty($value)"))).toEqual(["TYPE_MISMATCH"]);
    const nil = '<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/>';
    expect(codesOf(nil, content("empty($value)"))).toEqual([]);
    expect(codesOf("<r/>", complex(assert("empty($value)")))).toEqual([]);
  });

  it("takes a facet and an assert in one restriction of simple content", () => {
    const base = `<xs:complexType name="b"><xs:simpleContent><xs:extension base="xs:int">
      <xs:attribute name="a" type="xs:int"/></xs:extension></xs:simpleContent></xs:complexType>`;
    const xsd = complex(
      `<xs:simpleContent><xs:restriction base="b">${assertion("$value gt 0")}${assert("$value lt @a")}</xs:restriction></xs:simpleContent>`,
      base,
    );
    expect(codesOf('<r a="5">1</r>', xsd)).toEqual([]);
    expect(errorsOf('<r a="-5">0</r>', xsd).map(({ expected }) => expected)).toEqual([
      "$value gt 0",
      "$value lt @a",
    ]);
  });

  it("fails when the evaluation gives an error, and says why", () => {
    const [error] = errorsOf('<r min="0"/>', complex(MIN_MAX + assert("1 div @min gt 0")));
    expect(error.code).toBe("ASSERTION_FAILED");
    expect(codesOf('<r min="x"/>', complex(MIN_MAX + assert("@min le @max")))).toEqual([
      "ATTRIBUTE_INVALID",
      ...FAILED,
    ]);
  });
});

describe("xs:assertion", () => {
  it("checks an atomic value, on an element and an attribute, with those of the base type", () => {
    const even = `<xs:simpleType name="even"><xs:restriction base="xs:integer">${assertion("$value mod 2 = 0")}</xs:restriction></xs:simpleType>`;
    const xsd = simple("even", assertion("$value gt 10"), even);
    expect(codesOf("<r> 12 </r>", xsd)).toEqual([]);
    expect(errorsOf("<r>9</r>", xsd)).toMatchObject([
      { code: "ASSERTION_FAILED", element: "r", expected: "$value mod 2 = 0", actual: "9" },
      { code: "ASSERTION_FAILED", element: "r", expected: "$value gt 10", actual: "9" },
    ]);
    expect(codesOf("<r>x</r>", xsd)).toEqual(["TYPE_MISMATCH"]);
    const attribute = complex('<xs:attribute name="a" type="even"/>', even);
    expect(codesOf('<r a="2"/>', attribute)).toEqual([]);
    expect(codesOf('<r a="3"/>', attribute)).toEqual(FAILED);
  });

  it("gives the items of a list and the member type of a union", () => {
    const types = `<xs:simpleType name="l"><xs:list itemType="xs:int"/></xs:simpleType>
      <xs:simpleType name="u"><xs:union memberTypes="xs:int xs:date"/></xs:simpleType>`;
    const list = simple("l", assertion("count($value) = 2 and $value[1] lt $value[2]"), types);
    expect(codesOf("<r>9 10</r>", list)).toEqual([]);
    expect(codesOf("<r>10 9</r>", list)).toEqual(FAILED);
    const union = simple("u", assertion("$value instance of xs:date"), types);
    expect(codesOf("<r>2020-01-01</r>", union)).toEqual([]);
    expect(codesOf("<r>1</r>", union)).toEqual(FAILED);
  });

  it("decides which member type a value has", () => {
    const xsd = schema(`<xs:element name="r"><xs:simpleType><xs:union>
      <xs:simpleType><xs:restriction base="xs:int">${assertion("$value gt 5")}</xs:restriction></xs:simpleType>
    </xs:union></xs:simpleType></xs:element>`);
    expect(codesOf("<r>6</r>", xsd)).toEqual([]);
    expect(codesOf("<r>5</r>", xsd)).toEqual(["TYPE_MISMATCH"]);
  });

  it("checks defaults and enumerations in the schema", () => {
    const even = `<xs:simpleType name="even"><xs:restriction base="xs:integer">${assertion("$value mod 2 = 0")}</xs:restriction></xs:simpleType>`;
    const withDefault = (value: number) =>
      schema(`<xs:element name="r" type="even" default="${value}"/>${even}`);
    expect(codesOf("<r/>", withDefault(2))).toEqual([]);
    expect(codesOf("<r/>", withDefault(3))).toEqual(["SCHEMA_INVALID"]);
    const withEnumeration = (value: number) =>
      simple("even", `<xs:enumeration value="${value}"/>`, even);
    expect(codesOf("<r>2</r>", withEnumeration(2))).toEqual([]);
    expect(codesOf("<r>2</r>", withEnumeration(3))).toEqual(["SCHEMA_INVALID"]);
  });

  it("has no context item", () => {
    expect(codesOf("<r>1</r>", simple("xs:int", assertion(". = 1")))).toEqual(FAILED);
  });

  it("compares with the current date", () => {
    const past = simple("xs:date", assertion("$value lt current-date()"));
    expect(codesOf("<r>1900-01-01</r>", past)).toEqual([]);
    expect(codesOf("<r>2900-01-01</r>", past)).toEqual(FAILED);
  });

  it("resolves the prefix of a value as in the schema, like an enumeration", () => {
    const test = "$value = (xs:QName('xs:a'), xs:QName('b'))";
    const xsd = simple("xs:QName", assertion(test));
    expect(codesOf('<r xmlns:xs="http://www.w3.org/2001/XMLSchema">xs:a</r>', xsd)).toEqual([]);
    expect(codesOf("<r>b</r>", xsd)).toEqual([]);
    expect(codesOf("<r>c</r>", xsd)).toEqual(FAILED);
  });
});

describe("the expression in the schema", () => {
  it.each(["@a le", "", "unknown()", "p:a = 1", "$other = 1"])(
    "is a mistake when it is '%s', also when no document uses it",
    (test) => {
      const unused = [
        `<xs:complexType name="t">${assert(test)}</xs:complexType>`,
        `<xs:simpleType name="t"><xs:restriction base="xs:int">${assertion(test)}</xs:restriction></xs:simpleType>`,
      ];
      for (const type of unused)
        expect(errorsOf("<r/>", schema(`<xs:element name="r"/>${type}`))).toMatchObject([
          { code: "SCHEMA_INVALID", actual: test },
        ]);
    },
  );

  it("finds names without a prefix by xpathDefaultNamespace", () => {
    const xsd = (onAssert: string, onSchema = "") =>
      schema(
        `<xs:element name="r"><xs:complexType><xs:sequence><xs:element name="a"/></xs:sequence>
          <xs:assert test="a" ${onAssert}/></xs:complexType></xs:element>`,
        `targetNamespace="urn:t" elementFormDefault="qualified" ${onSchema}`,
      );
    const codes = (onAssert: string, onSchema?: string) =>
      codesOf('<r xmlns="urn:t"><a/></r>', xsd(onAssert, onSchema));
    const given = (value: string) => `xpathDefaultNamespace="${value}"`;
    expect(codes("")).toEqual(FAILED);
    expect(codes(given("urn:t"))).toEqual([]);
    expect(codes(given("##targetNamespace"))).toEqual([]);
    expect(codes(`xmlns="urn:t" ${given("##defaultNamespace")}`)).toEqual([]);
    expect(codes(given("##defaultNamespace"))).toEqual(FAILED);
    expect(codes("", given("##targetNamespace"))).toEqual([]);
    expect(codes(given("##local"), given("##targetNamespace"))).toEqual(FAILED);
  });

  it("does not ignore an xpathDefaultNamespace that an identity constraint would need", () => {
    const xsd = schema(
      `<xs:element name="r"><xs:unique name="u"><xs:selector xpath="a"/><xs:field xpath="@b"/></xs:unique></xs:element>`,
      'xpathDefaultNamespace="##targetNamespace"',
    );
    expect(errorsOf("<r/>", xsd)).toMatchObject([
      { code: "SCHEMA_INVALID", actual: "xpathDefaultNamespace" },
    ]);
  });
});

describe("mixed on a type and on its complex content", () => {
  it("may not differ in XSD 1.1", () => {
    const xsd = (value: string) =>
      schema(`<xs:element name="r" type="t"/><xs:complexType name="t" mixed="true">
        <xs:complexContent mixed="${value}"><xs:extension base="xs:anyType"/></xs:complexContent></xs:complexType>`);
    expect(codesOf("<r/>", xsd("1"))).toEqual([]);
    expect(codesOf("<r/>", xsd("false"))).toEqual(["SCHEMA_INVALID"]);
    expect(errorsOf("<r/>", xsd("false"), "1.0")).toEqual([]);
  });
});
