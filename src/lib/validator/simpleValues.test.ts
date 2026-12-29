import { Checkr } from "@lib/core/main";

const errorsOf = (value: string, declarations: string) =>
  new Checkr().validate(
    `<F>${value}</F>`,
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declarations}</xs:schema>`,
  ).errors;

/** The error codes for a value of a restriction. A key of `facets` may end in a digit, to use a facet twice. */
const codes = (value: string, base: string, facets: Record<string, string> = {}) => {
  const list = Object.entries(facets).map(([n, v]) => `<xs:${n.replace(/\d$/, "")} value="${v}"/>`);
  return errorsOf(
    value,
    `<xs:element name="F"><xs:simpleType><xs:restriction base="${base}">${list.join("")}</xs:restriction>
    </xs:simpleType></xs:element><xs:simpleType name="Ints"><xs:list itemType="xs:integer"/></xs:simpleType>`,
  ).map((error) => error.code);
};

const RANGE = ["RANGE_VIOLATION"];
const PATTERN = ["PATTERN_MISMATCH"];
const TYPE = ["TYPE_MISMATCH"];
const BIG = "9223372036854775806";

describe("the value of an element with a simple type", () => {
  it.each<[string, string, Record<string, string>, string[]]>([
    ["xs:integer", "5", { minInclusive: "5" }, []],
    ["xs:integer", "4", { minInclusive: "5" }, RANGE],
    ["xs:integer", "11", { maxInclusive: "10" }, RANGE],
    ["xs:integer", "0", { minExclusive: "0" }, RANGE],
    ["xs:integer", "100", { maxExclusive: "100" }, RANGE],
    ["xs:integer", "abc", { minInclusive: "0", maxInclusive: "100" }, TYPE],
    ["xs:decimal", "0.5", { minInclusive: "0", maxExclusive: "1" }, []],
    ["xs:int", "+5", { minInclusive: "5" }, []],
    ["xs:positiveInteger", "11", { maxInclusive: "10" }, RANGE],
    ["xs:integer", "1234", { totalDigits: "3" }, RANGE],
    ["xs:integer", "-0123", { totalDigits: "3" }, []],
    ["xs:decimal", "+1.50", { totalDigits: "2", fractionDigits: "1" }, []],
    ["xs:decimal", ".345", { totalDigits: "4", fractionDigits: "2" }, RANGE],
    ["xs:double", "1.5E3", { minInclusive: "1000" }, []],
    ["xs:double", "INF", { maxInclusive: "10" }, RANGE],
    ["xs:double", "NaN", { maxInclusive: "10" }, RANGE],
    // Exact above 2^53, where a number would round both sides to the same value
    ["xs:long", "9223372036854775807", { minExclusive: BIG }, []],
    ["xs:long", "9223372036854775807", { maxInclusive: BIG }, RANGE],
    ["xs:string", "AB", { length: "5" }, RANGE],
    ["xs:string", "ABCDE", { length: "5" }, []],
    ["xs:string", "a", { minLength: "2" }, RANGE],
    ["xs:string", "abc", { maxLength: "2" }, RANGE],
    // A pattern applies to the whole value
    ["xs:float", "54E-1", { pattern: "\\d{2}E|\\d{2}E-\\d" }, []],
    ["xs:float", "9113754E-14", { pattern: "\\d{2}E|\\d{2}E-\\d" }, PATTERN],
    ["xs:string", "b", { pattern1: "a", pattern2: "b" }, []],
    ["xs:string", "b", { enumeration1: "a", enumeration2: "b" }, []],
    ["xs:string", "c", { enumeration1: "a", enumeration2: "b" }, TYPE],
    // An enumeration is compared by value
    ["xs:decimal", "1.0", { enumeration: "1" }, []],
    ["xs:dateTime", "2002-01-01T12:01:01Z", { enumeration: "2002-01-01T12:01:01-00:00" }, []],
    ["xs:dateTime", "2002-01-01T12:01:01", { enumeration: "2002-01-01T12:01:01Z" }, TYPE],
    ["xs:string", "first_last", { pattern: "\\w+" }, PATTERN],
  ])("%s '%s' with %o gives %j", (type, value, facets, expected) => {
    expect(codes(value, type, facets)).toEqual(expected);
  });

  it.each<[string, Record<string, string>, string[]]>([
    ["1 2 3", {}, []],
    ["", {}, []],
    ["1 abc 3", {}, TYPE],
    ["x 1 y", {}, [...TYPE, ...TYPE]],
    ["1 2 3", { length: "3" }, []],
    ["1 2", { length: "3" }, RANGE],
    ["1 2 3 4", { length: "3" }, RANGE],
    ["1", { minLength: "2" }, RANGE],
    ["1 2 3 4", { maxLength: "3" }, RANGE],
    ["1 2 3", { enumeration1: "1 2 3", enumeration2: "4 5 6" }, []],
    ["7 8 9", { enumeration1: "1 2 3", enumeration2: "4 5 6" }, TYPE],
    ["1\n  2", { pattern: "\\d+ \\d+" }, []],
    ["1 2 3", { pattern: "\\d+ \\d+" }, PATTERN],
  ])("a list '%s' with %o gives %j", (value, facets, expected) => {
    expect(codes(value, "Ints", facets)).toEqual(expected);
  });

  it("gives the number of list items that is expected and found", () => {
    const xsd = `<xs:element name="F"><xs:simpleType><xs:restriction>
      <xs:simpleType><xs:list itemType="xs:int"/></xs:simpleType><xs:length value="3"/>
    </xs:restriction></xs:simpleType></xs:element>`;
    expect(errorsOf("1 2", xsd)).toMatchObject([{ element: "F", expected: 3, actual: 2 }]);
  });

  it.each([
    ["42", "xs:integer xs:string", []],
    ["hello", "xs:integer xs:string", []],
    ["2023-01-01", "xs:integer xs:date", []],
    ["not-a-date", "xs:integer xs:date", TYPE],
  ])("a union: '%s' as %s gives %j", (value, members, expected) => {
    const xsd = `<xs:element name="F"><xs:simpleType><xs:union memberTypes="${members}"/></xs:simpleType></xs:element>`;
    expect(errorsOf(value, xsd).map((error) => error.code)).toEqual(expected);
  });

  it.each<[string, string, Record<string, string>, string[]]>([
    ["preserve", "  hello   world  ", { pattern: "hello world" }, PATTERN],
    ["replace", "hello\tworld", { pattern: "hello world" }, []],
    ["replace", " hello world", { pattern: "hello world" }, PATTERN],
    ["collapse", "  hello   world  ", { pattern: "hello world" }, []],
    ["collapse", "  a  ", { minLength: "3" }, RANGE],
    ["collapse", "  a  b  c  ", { maxLength: "4" }, RANGE],
  ])("whiteSpace %s: '%s' with %o gives %j", (whiteSpace, value, facets, expected) => {
    expect(codes(value, "xs:string", { whiteSpace, ...facets })).toEqual(expected);
  });

  it.each([
    ["xs:long", "9223372036854775807", true],
    ["xs:long", "not-a-number", false],
    ["xs:int", "2147483647", true],
    ["xs:int", "2147483648", false],
    ["xs:int", "-2147483648", true],
    ["xs:short", "32767", true],
    ["xs:short", "32768", false],
    ["xs:byte", "127", true],
    ["xs:byte", "128", false],
    ["xs:byte", "-128", true],
    ["xs:unsignedLong", "0", true],
    ["xs:unsignedLong", "-1", false],
    ["xs:unsignedInt", "4294967295", true],
    ["xs:unsignedInt", "4294967296", false],
    ["xs:unsignedShort", "65535", true],
    ["xs:unsignedShort", "65536", false],
    ["xs:unsignedByte", "255", true],
    ["xs:unsignedByte", "256", false],
    ["xs:nonNegativeInteger", "0", true],
    ["xs:nonNegativeInteger", "-1", false],
    ["xs:positiveInteger", "1", true],
    ["xs:positiveInteger", "0", false],
    ["xs:negativeInteger", "-1", true],
    ["xs:negativeInteger", "0", false],
    ["xs:nonPositiveInteger", "0", true],
    ["xs:nonPositiveInteger", "1", false],
    ["xs:dateTime", "2023-01-01T12:00:00", true],
    ["xs:dateTime", "2023-01-01T12:00:00Z", true],
    ["xs:dateTime", "2023-01-01T12:00:00+05:30", true],
    ["xs:dateTime", "2023-01-01", false],
    ["xs:time", "12:00:00", true],
    ["xs:time", "12:00:00Z", true],
    ["xs:time", "not-a-time", false],
    ["xs:anyURI", "http://example.com", true],
    ["xs:normalizedString", "hello world", true],
    ["xs:normalizedString", "hello\tworld", true],
    ["xs:token", "hello world", true],
    ["xs:token", "hello\tworld", true],
    ["xs:token", "double  space", true],
    ["xs:NMTOKEN", "valid-token", true],
    ["xs:NMTOKEN", "invalid token", false],
    ["xs:NCName", "validName", true],
    ["xs:NCName", "1invalid", false],
    ["xs:NCName", "invalid:name", false],
    ["xs:Name", "valid:Name", true],
    ["xs:Name", "1invalid", false],
    ["xs:language", "en", true],
    ["xs:language", "en-GB", true],
    ["xs:language", "zh-Hant-TW", true],
    ["xs:language", "not valid!", false],
    ["xs:NMTOKENS", "foo bar baz", true],
    ["xs:NMTOKENS", "foo", true],
    ["xs:NMTOKENS", "foo bar!", false],
    ["xs:duration", "P1Y2M3DT4H5M6S", true],
    ["xs:duration", "PT30S", true],
    ["xs:duration", "P1Y", true],
    ["xs:duration", "not-duration", false],
    ["xs:gYear", "2024", true],
    ["xs:gYear", "2024Z", true],
    ["xs:gYear", "abc", false],
    ["xs:gYearMonth", "2024-01", true],
    ["xs:gYearMonth", "2024-1", false],
    ["xs:gMonth", "--03", true],
    ["xs:gMonth", "-03", false],
    ["xs:gDay", "---15", true],
    ["xs:gDay", "--15", false],
    ["xs:gMonthDay", "--03-15", true],
    ["xs:gMonthDay", "03-15", false],
    ["xs:hexBinary", "DEADBEEF", true],
    ["xs:hexBinary", "deadbeef", true],
    ["xs:hexBinary", "DEF", false],
    ["xs:hexBinary", "GG", false],
    ["xs:base64Binary", "SGVsbG8=", true],
    ["xs:base64Binary", "SGVsbG8gV29ybGQ=", true],
    ["xs:base64Binary", "!!!not-base64!!!", false],
  ])("type %s with value '%s' → valid: %s", (type, value, valid) => {
    expect(codes(value, type)).toEqual(valid ? [] : TYPE);
  });

  it.each([
    ['nillable="true"', "true", "", []],
    ['nillable="true"', "1", "", []],
    ['nillable="true"', "true", "42", TYPE],
    ['nillable="true"', "false", "42", []],
    ['nillable="true"', "false", "", TYPE],
    ["", "true", "", ["NIL_NOT_ALLOWED"]],
  ])("declared '%s', xsi:nil='%s' and '%s' gives %j", (declared, nil, value, expected) => {
    const { errors } = new Checkr().validate(
      `<F xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="${nil}">${value}</F>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="F" type="xs:integer" ${declared}/></xs:schema>`,
    );
    expect(errors.map((error) => error.code)).toEqual(expected);
  });
});
