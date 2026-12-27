import { describe, expect, it } from "vitest";
import { patternToRegExp } from "@lib/validator/utils/xsdPattern.js";

describe("patternToRegExp", () => {
  it.each([
    [String.raw`^\i\c*$`, "_a-1", "1a"],
    [String.raw`^[\i-]+$`, "a-b", "a1"],
    [String.raw`^\I$`, "1", "a"],
    [String.raw`^[\C]$`, "/", "."],
    [String.raw`^\p{Nd}+$`, "12", "a"],
    [String.raw`^\w$`, "\u00e9", "-"],
    [String.raw`^\\i$`, "\\i", "a"],
    [String.raw`^\-a$`, "-a", "a"],
  ])("%s matches %s and not %s", (pattern, right, wrong) => {
    expect(patternToRegExp(pattern).test(right)).toBe(true);
    expect(patternToRegExp(pattern).test(wrong)).toBe(false);
  });

  it("throws on a pattern that is no regular expression", () => {
    expect(() => patternToRegExp("(")).toThrow(SyntaxError);
  });
});
