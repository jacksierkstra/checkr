import { describe, expect, it } from "vitest";
import { valueLength } from "@lib/validator/utils/valueLength.js";

describe("valueLength", () => {
  it.each([
    ["abcdef", "xs:hexBinary", 3],
    ["MS0yLTM=", "xs:base64Binary", 5],
    ["ab  cd", "xs:NMTOKENS", 2],
    ["a:b", "xs:QName", undefined],
    ["abc", "xs:string", 3],
    ["abc", undefined, 3],
  ])("measures %s of type %s as %s", (text, type, length) => {
    expect(valueLength(text, type)).toBe(length);
  });
});
