import { parseNumericValue } from "@lib/xsd/utils/numericValue";

describe("parseNumericValue", () => {
  it.each([
    ["+5", 5],
    [" -1.5E3 ", -1500],
    ["9007199254740991", 9007199254740991],
    ["INF", Infinity],
    ["-INF", -Infinity],
    ["NaN", NaN],
    ["", NaN],
  ])("parses '%s'", (text, expected) => {
    expect(parseNumericValue(text)).toBe(expected);
  });
});
