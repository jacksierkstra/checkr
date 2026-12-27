import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { matchesPattern, patternToRegExp } from "@lib/validator/utils/xsdPattern.js";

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
    [String.raw`\w`, "\u00e9", "-"],
    [String.raw`\W`, "-", "_"],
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
    [String.raw`[\d-x]`, "-", "y"],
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

  it.each(["(", "[a", "a\\", String.raw`\p{IsNowhere}`])("throws on %s", (pattern) => {
    expect(() => patternToRegExp(pattern)).toThrow(SyntaxError);
    expect(matchesPattern("a", pattern)).toBe(false);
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
    ["(", "a", false],
  ])("%s on %s gives %s for elements, lists and attributes", (pattern, value, valid) => {
    const expected = valid ? [] : ["PATTERN_MISMATCH"];
    const attribute = `<xs:complexType><xs:attribute name="a">${simpleType(pattern)}</xs:attribute></xs:complexType>`;
    expect(codes(`<e>${value}</e>`, simpleType(pattern))).toEqual(expected);
    expect(codes(`<e>${value}</e>`, listType(pattern))).toEqual(expected);
    expect(codes(`<e a="${value}"/>`, attribute)).toEqual(expected);
  });
});
