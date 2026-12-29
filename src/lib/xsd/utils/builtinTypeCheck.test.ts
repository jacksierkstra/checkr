import { Checkr } from "@lib/core/main";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck";

describe("isValidBuiltinType", () => {
  it.each([
    ["xs:string", "anything", true],
    ["xs:boolean", "true", true],
    ["xs:boolean", "yes", false],
    ["xs:integer", "42", true],
    ["xs:integer", "3.14", false],
    // xs:decimal — sign, leading zeros, dot-only forms (§3.2.3)
    ["xs:decimal", "3.14", true],
    ["xs:decimal", "-3.14", true],
    ["xs:decimal", "+1.5", true],
    ["xs:decimal", ".5", true],
    ["xs:decimal", "001.23", true],
    ["xs:decimal", "1.500", true],
    ["xs:decimal", "abc", false],
    ["xs:decimal", "1E2", false], // scientific notation not valid for xs:decimal
    // xs:float / xs:double — IEEE 754 specials (§3.2.4–3.2.5)
    ["xs:float", "3.14", true],
    ["xs:float", "+3.14", true],
    ["xs:float", "INF", true],
    ["xs:float", "-INF", true],
    ["xs:float", "NaN", true],
    ["xs:float", "inf", false], // case-sensitive
    ["xs:float", "nan", false],
    ["xs:double", "INF", true],
    ["xs:double", "-INF", true],
    ["xs:double", "NaN", true],
    ["xs:double", "1.5E10", true],
    // xs:date — optional timezone (§3.2.9)
    ["xs:date", "2024-01-15", true],
    ["xs:date", "2024-01-15Z", true],
    ["xs:date", "2024-01-15+05:30", true],
    ["xs:date", "2024-01-15-08:00", true],
    ["xs:date", "24-01-15", false],
    ["xs:dateTime", "2024-01-15T10:30:00Z", true],
    ["xs:dateTime", "2024-01-15", false],
    ["xs:time", "10:30:00", true],
    ["xs:time", "abc", false],
    // xs:duration — bare T must be rejected (§3.2.6)
    ["xs:duration", "P1Y", true],
    ["xs:duration", "PT1H", true],
    ["xs:duration", "P1Y2M3DT4H5M6.789S", true],
    ["xs:duration", "-P1M", true],
    ["xs:duration", "P", false],
    ["xs:duration", "-P", false],
    ["xs:duration", "PT", false], // T with no time fields
    // xs:gYear timezone offset range (§3.2.10)
    ["xs:gYear", "2024", true],
    ["xs:gYear", "2024Z", true],
    ["xs:gYear", "2024+14:00", true],
    ["xs:gYear", "2024+15:00", false], // offset out of range
    // xs:gMonthDay
    ["xs:gMonthDay", "--01-15", true],
    ["xs:gMonthDay", "--01-15Z", true],
    ["xs:gMonthDay", "--01-15+25:00", false], // offset out of range
    ["xs:NCName", "valid", true],
    ["xs:NCName", "1invalid", false],
    // xs:long — 64-bit signed range
    ["xs:long", "0", true],
    ["xs:long", "9223372036854775807", true], // INT64_MAX
    ["xs:long", "-9223372036854775808", true], // INT64_MIN
    ["xs:long", "9223372036854775808", false], // INT64_MAX + 1
    ["xs:long", "-9223372036854775809", false], // INT64_MIN - 1
    ["xs:long", "3.14", false],
    // xs:unsignedLong — 64-bit unsigned range
    ["xs:unsignedLong", "0", true],
    ["xs:unsignedLong", "18446744073709551615", true], // UINT64_MAX
    ["xs:unsignedLong", "18446744073709551616", false], // UINT64_MAX + 1
    ["xs:unsignedLong", "-1", false],
    ["xs:ID", "myId", true],
    ["xs:ID", "123bad", false],
    ["xs:IDREF", "ref1", true],
    ["xs:IDREF", "-bad", false],
    ["xs:IDREFS", "ref1 ref2", true],
    ["xs:IDREFS", "ref1 123bad", false],
    ["xs:IDREFS", "", false],
    ["xs:ENTITY", "myEntity", true],
    ["xs:ENTITY", "bad entity", false],
    ["xs:ENTITIES", "e1 e2", true],
    ["xs:ENTITIES", "", false],
    ["xs:QName", "myName", true],
    ["xs:QName", "ns:myName", true],
    ["xs:QName", "123:bad", false],
    ["xs:NOTATION", "ns:notation", true],
    ["xs:NOTATION", "123bad", false],
    ["xs:language", "en-GB", true],
    ["xs:language", "not valid!", false],
    ["xs:hexBinary", "DEADBEEF", true],
    ["xs:hexBinary", "DEF", false],
    ["xs:base64Binary", "SGVsbG8=", true],
    ["xs:base64Binary", "!!!", false],
    ["xs:unknownCustomType", "any value", true],
  ])("isValidBuiltinType(%s, %s) === %s", (type: string, value: string, expected: boolean) => {
    expect(isValidBuiltinType(value, type)).toBe(expected);
  });
});

describe("built-in types through Checkr, on elements and on attributes", () => {
  const schemaFor = (type: string) => `
    <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="root">
        <xs:complexType>
          <xs:sequence><xs:element name="value" type="${type}" minOccurs="0"/></xs:sequence>
          <xs:attribute name="value" type="${type}"/>
        </xs:complexType>
      </xs:element>
    </xs:schema>`;

  it.each([
    ["xs:decimal", "+1.5", true],
    ["xs:decimal", ".5", true],
    ["xs:decimal", "1.", true],
    ["xs:double", "INF", true],
    ["xs:double", "NaN", true],
    ["xs:double", "1.5E3", true],
    ["xs:float", "INF", true],
    ["xs:float", "NaN", true],
    ["xs:float", "1.5E3", true],
    ["xs:long", "9223372036854775807", true],
    ["xs:long", "9223372036854775808", false],
    ["xs:unsignedLong", "18446744073709551615", true],
    ["xs:unsignedLong", "18446744073709551616", false],
    ["xs:ID", "1a", false],
    ["xs:IDREF", "1a", false],
    ["xs:ENTITY", "1a", false],
    ["xs:QName", "a:b:c", false],
    ["xs:duration", "P1YT", false],
    ["xs:gYear", "2024+99:00", false],
    ["xs:integer", "+5", true],
    ["xs:int", "+5", true],
    ["xs:unsignedByte", "+5", true],
    ["xs:positiveInteger", "+5", true],
    ["xs:negativeInteger", "+5", false],
    ["xs:date", "2024-01-15Z", true],
    ["xs:date", "2024-13-45", false],
    ["xs:date", "2024-02-29", true],
    ["xs:date", "2023-02-29", false],
    ["xs:date", "1900-02-29", false],
    ["xs:date", "2024-04-31", false],
    ["xs:date", "2024-01-15+99:00", false],
    ["xs:dateTime", "2023-02-29T10:00:00", false],
    ["xs:dateTime", "2024-01-15T24:00:00", true],
    ["xs:dateTime", "2024-01-15T25:00:00", false],
    ["xs:time", "10:60:00", false],
    ["xs:gYearMonth", "2024-13", false],
    ["xs:gMonth", "--13", false],
    ["xs:gDay", "---32", false],
    ["xs:gMonthDay", "--13-45", false],
    ["xs:gMonthDay", "--02-29", true],
    ["xs:gMonthDay", "--02-30", false],
    // Whitespace is normalised before the check
    ["xs:token", "a  b", true],
    ["xs:token", " a ", true],
    ["xs:int", " 5 ", true],
    ["xs:int", "5 5", false],
    ["xs:int", "\u00a05", false], // a no-break space is not whitespace in XML
    ["xs:normalizedString", "a&#10;b", true],
    ["xs:anyURI", "", true],
    ["xs:anyURI", "http://example.com/a%20b?c=d:e#f", true],
    ["xs:anyURI", "urn:a:b", true],
    ["xs:anyURI", "file:///C:/a", true],
    ["xs:anyURI", "../a b/{c}>\\\u00e9", true],
    ["xs:anyURI", "a/b:c", true],
    ["xs:anyURI", "#a:b", true],
    ["xs:anyURI", ":a", false],
    ["xs:anyURI", "a:", false],
    ["xs:anyURI", "a:#b", false],
    ["xs:anyURI", "1:a", false],
    ["xs:anyURI", "100%", false],
    ["xs:anyURI", "a%2x", false],
    ["xs:anyURI", "//", false],
    ["xs:anyURI", "///a", false],
    ["xs:anyURI", "//host", true],
    ["xs:gYear", "0000", false],
    ["xs:gYear", "-0000", false],
    ["xs:gYear", "0001", true],
    ["xs:gYear", "-0001", true],
    ["xs:gYear", "12026", true],
    ["xs:gYear", "02026", false],
    ["xs:dateTime", "0000-01-01T00:00:00", false],
    ["xs:QName", "xmlns:a", false],
    ["xs:QName", "xmlns", true],
    ["xs:base64Binary", "abc=", true],
    ["xs:base64Binary", "abd=", false],
    ["xs:base64Binary", "ab==", false],
    ["xs:base64Binary", "aQ==", true],
    ["xs:base64Binary", "a Q = =", true],
    ["xs:base64Binary", "a===", false],
    // The name characters of XML 1.0
    ["xs:NCName", "d\u00b7\u00b7d", true],
    ["xs:NCName", "A\u01bba", true],
    ["xs:NCName", "\u00b7d", false],
    ["xs:NCName", "1a", false],
    ["xs:NCName", "a:b", false],
    ["xs:ENTITY", "\u00e9t\u00e9", true],
    ["xs:QName", "\u00e9:\u00e9", true],
    ["xs:Name", ":\u00e9", true],
    ["xs:Name", "\u00d7", false],
    ["xs:NMTOKEN", "\u00b7d", true],
    ["xs:NMTOKEN", "\u00d7", false],
    ["xs:gMonth", "--03", true],
    ["xs:gMonth", "--03--", false],
    ["xs:gMonth", "--03-", false],
  ])("%s '%s' → valid: %s", (type: string, value: string, valid: boolean) => {
    const codes = (xml: string) =>
      new Checkr().validate(xml, schemaFor(type)).errors.map((e) => e.code);
    expect(codes(`<root><value>${value}</value></root>`)).toEqual(valid ? [] : ["TYPE_MISMATCH"]);
    expect(codes(`<root value="${value}"/>`)).toEqual(valid ? [] : ["ATTRIBUTE_INVALID"]);
  });
});

describe("whitespace and facets through Checkr, on elements and on attributes", () => {
  it.each([
    ["xs:string", '<xs:enumeration value="a"/>', "a", " a "],
    ["xs:string", '<xs:pattern value="a  b"/>', "a  b", "a b"],
    ["xs:normalizedString", '<xs:pattern value="a b "/>', "a&#10;b&#9;", "a b"],
    ["xs:token", '<xs:enumeration value=" a  b "/>', "a   b", "ab"],
    ["xs:token", '<xs:length value="3"/>', " a  b ", "a  bc"],
    ["xs:int", '<xs:pattern value="[0-9]"/>', " 5 ", "55"],
    ["xs:string", '<xs:whiteSpace value="collapse"/><xs:length value="1"/>', " a ", " ab "],
  ])("%s with %s accepts '%s' and rejects '%s'", (base, facets, valid, invalid) => {
    const schema = `
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:simpleType name="T"><xs:restriction base="${base}">${facets}</xs:restriction></xs:simpleType>
        <xs:element name="root">
          <xs:complexType>
            <xs:sequence><xs:element name="value" type="T" minOccurs="0"/></xs:sequence>
            <xs:attribute name="value" type="T"/>
          </xs:complexType>
        </xs:element>
      </xs:schema>`;
    const isValid = (xml: string) => new Checkr().validate(xml, schema).valid;
    expect(isValid(`<root><value>${valid}</value></root>`)).toBe(true);
    expect(isValid(`<root value="${valid}"/>`)).toBe(true);
    expect(isValid(`<root><value>${invalid}</value></root>`)).toBe(false);
    expect(isValid(`<root value="${invalid}"/>`)).toBe(false);
  });

  it("checks each union member by the whitespace rule of its own type", () => {
    const schema = `
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="v">
          <xs:simpleType><xs:union memberTypes="xs:int"><xs:simpleType>
            <xs:restriction base="xs:token"><xs:enumeration value="a b"/></xs:restriction>
          </xs:simpleType></xs:union></xs:simpleType>
        </xs:element>
      </xs:schema>`;
    const codes = (value: string) =>
      new Checkr().validate(`<v>${value}</v>`, schema).errors.map((e) => e.code);
    expect(codes(" 1 ")).toEqual([]);
    expect(codes("a  b")).toEqual([]);
    expect(codes("a c")).toEqual(["TYPE_MISMATCH"]);
  });
});
