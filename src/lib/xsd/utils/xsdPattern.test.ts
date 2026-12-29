import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { patternToRegExp } from "@lib/xsd/utils/xsdPattern.js";

describe("patternToRegExp", () => {
  it.each([
    ["a", "a", "xax"],
    ["a|b", "b", "bx"],
    [String.raw`\i\c*`, "_a-1", "1a"],
    [String.raw`[\i-]+`, "a-b", "a1"],
    [String.raw`\I`, "1", "a"],
    [String.raw`[\C]`, "/", "."],
    [String.raw`[\i-[:]]`, "a", ":"],
    [String.raw`\p{Nd}+`, "12", "a"],
    [String.raw`\d`, "\u0663", "a"],
    [String.raw`[\D]`, "a", "\u0663"],
    [String.raw`\w`, "\u00e9", "_"],
    [String.raw`\w`, "+", "-"],
    [String.raw`\W`, "_", "a"],
    [String.raw`\s`, "\t", "\u00a0"],
    [String.raw`[\S]`, "\u00a0", "\t"],
    [".", "\u2028", "\n"],
    [".", "\u{1F600}", "ab"],
    [String.raw`\\i`, "\\i", "a"],
    [String.raw`\-a`, "-a", "a"],
    ["^a", "^a", "a"],
    ["a$", "a$", "a"],
    ["[a^]", "^", "b"],
    ["[^^$]", "a", "^"],
    [String.raw`[a\-c]`, "-", "b"],
    ["[a-c-]", "-", "d"],
    [String.raw`[\d-]`, "-", "y"],
    ["[-a]", "-", "b"],
    ["[a--[b]]", "-", "b"],
    ["a?", "", "aa"],
    [String.raw`\/`, "/", "a"],
    ["[a-z-[aeiou]]", "b", "a"],
    ["[^a-c-[x]]", "d", "x"],
    ["[a-z-[a-m-[c]]]", "c", "b"],
    ["[a-z-[aeiou]]{2}", "bc", "ba"],
    [String.raw`\p{IsGreek}`, "\u03b1", "a"],
    [String.raw`\P{IsGreek}`, "a", "\u03b1"],
    [String.raw`\P{IsBasicLatin}`, "\u03b1", "a"],
    [String.raw`[\p{IsLatin-1Supplement}x]`, "\u00e9", "a"],
  ])("%s matches %j and not %j", (pattern, right, wrong) => {
    expect(patternToRegExp(pattern).test(right)).toBe(true);
    expect(patternToRegExp(pattern).test(wrong)).toBe(false);
  });

  it.each([
    "(",
    "a)(b",
    "[a",
    "a\\",
    "a**",
    "a{,2}",
    "a{2,1}",
    "[b-a]",
    String.raw`\p{IsNowhere}`,
    // JavaScript runs the rest
    "(?:a)",
    "(?=a)",
    "a+?",
    String.raw`(a)\1`,
    String.raw`\ba`,
    String.raw`\u0061`,
    String.raw`\p{Letter}`,
    "[]",
    "[^]",
    "[[a]",
    "[a-c-e]",
    String.raw`[\d-x]`,
    "[--a]",
    "[a-[b]c]",
    "[-[a]]",
  ])("throws on %s", (pattern) => {
    expect(() => patternToRegExp(pattern)).toThrow(SyntaxError);
  });
});

describe("a pattern in a schema", () => {
  const simpleType = (pattern: string) =>
    `<xs:simpleType><xs:restriction base="xs:string"><xs:pattern value="${pattern}"/></xs:restriction></xs:simpleType>`;
  const listType = (pattern: string) =>
    `<xs:simpleType><xs:restriction><xs:simpleType><xs:list itemType="xs:string"/></xs:simpleType><xs:pattern value="${pattern}"/></xs:restriction></xs:simpleType>`;
  const codes = (xml: string, content: string) =>
    new Checkr()
      .validate(
        xml,
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="e">${content}</xs:element></xs:schema>`,
      )
      .errors.map((error) => error.code);

  it.each([
    ["a", "xax", false],
    [String.raw`\i\c*`, "abc", true],
    ["[a-z-[aeiou]]", "b", true],
    ["[a-z-[aeiou]]", "a", false],
    [String.raw`\p{L}`, "b", true],
    ["^a", "^a", true],
    [String.raw`[\i-[:]]`, "a", true],
  ])("%s on %s gives %s for elements, lists and attributes", (pattern, value, valid) => {
    const expected = valid ? [] : ["PATTERN_MISMATCH"];
    const attribute = `<xs:complexType><xs:attribute name="a">${simpleType(pattern)}</xs:attribute></xs:complexType>`;
    expect(codes(`<e>${value}</e>`, simpleType(pattern))).toEqual(expected);
    expect(codes(`<e>${value}</e>`, listType(pattern))).toEqual(expected);
    expect(codes(`<e a="${value}"/>`, attribute)).toEqual(expected);
  });

  it.each([
    ["[a", ["SCHEMA_INVALID"]],
    ["(?:a)", ["SCHEMA_INVALID"]],
    [" +", []],
  ])("checks the schema for %j once and gives %j", (pattern, expected) => {
    const twice = `<xs:complexType><xs:sequence><xs:element name="f" maxOccurs="2">${simpleType(pattern)}</xs:element></xs:sequence></xs:complexType>`;
    expect(codes("<e><f> </f><f> </f></e>", twice)).toEqual(expected);
  });

  it("keeps a value that fits one of several patterns", () => {
    const patterns = simpleType("a").replace("</xs:restriction>", '<xs:pattern value="b|c"/>$&');
    expect(codes("<e>c</e>", patterns)).toEqual([]);
    expect(codes("<e>ab</e>", patterns)).toEqual(["PATTERN_MISMATCH"]);
  });
});
