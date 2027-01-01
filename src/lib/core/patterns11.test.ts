import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";

const codesOf = (xsdVersion: XsdVersion, pattern: string, value: string): string[] =>
  new Checkr({ xsdVersion })
    .validate(
      `<e>${value}</e>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="e"><xs:simpleType>
        <xs:restriction base="xs:string"><xs:pattern value="${pattern}"/></xs:restriction>
      </xs:simpleType></xs:element></xs:schema>`,
    )
    .errors.map(({ code }) => code);

const INVALID = ["SCHEMA_INVALID"];
const MISMATCH = ["PATTERN_MISMATCH"];

describe("the patterns of XSD 1.1", () => {
  it.each([
    ["[a-c-1-4]+", "b-3", "d"],
    ["[^a-d-b-c]", "e", "-"],
    ["[a-z-+]+", "a-+", "="],
    [String.raw`[\w-.]+`, "a-.", "/"],
    [String.raw`[\d-a-c]+`, "1-b", "d"],
    ["[a-c-e-[b]]+", "a-e", "b"],
    ["[a-c--]+", "b-", "d"],
  ])("reads the hyphen in %s as itself, which 1.0 rejects", (pattern, right, wrong) => {
    expect(codesOf("1.0", pattern, right)).toEqual(INVALID);
    expect(codesOf("1.1", pattern, right)).toEqual([]);
    expect(codesOf("1.1", pattern, wrong)).toEqual(MISMATCH);
  });

  it.each([
    String.raw`\p{IsaA0-a9}`,
    String.raw`\P{IsNowhere}`,
    String.raw`[\p{IsNowhere}]`,
    String.raw`\p{Isconstructor}`,
  ])("lets %s match every character, which 1.0 rejects", (pattern) => {
    for (const value of ["a", "\n", "\u{10000}"]) {
      expect(codesOf("1.0", pattern, value)).toEqual(INVALID);
      expect(codesOf("1.1", pattern, value)).toEqual([]);
    }
    expect(codesOf("1.1", pattern, "ab")).toEqual(MISMATCH);
  });

  it.each([
    "[--z]",
    "[a--z]",
    "[a--]",
    "[a-c--e]",
    "[+--]",
    String.raw`[\d--z]`,
    String.raw`[a-\d]`,
    "[]",
    "[^]",
    "[^-[a]]",
    "[[a]",
    String.raw`\p{Is}`,
    String.raw`\p{IsNo_where}`,
    String.raw`\p{Letter}`,
  ])("rejects %s in both versions", (pattern) => {
    expect(codesOf("1.0", pattern, "a")).toEqual(INVALID);
    expect(codesOf("1.1", pattern, "a")).toEqual(INVALID);
  });

  it.each([
    ["[a--[b]]", "-", "b"],
    ["[a-c-]", "-", "d"],
    ["[-a]", "-", "b"],
    ["[--]", "-", "a"],
    ["[--[a]]", "-", "a"],
    ["[a-z-[aeiou]]", "b", "a"],
    [String.raw`\p{IsGreek}`, "\u03b1", "a"],
  ])("judges %s as 1.0 does", (pattern, right, wrong) => {
    for (const version of ["1.0", "1.1"] as const) {
      expect(codesOf(version, pattern, right)).toEqual([]);
      expect(codesOf(version, pattern, wrong)).toEqual(MISMATCH);
    }
  });
});
