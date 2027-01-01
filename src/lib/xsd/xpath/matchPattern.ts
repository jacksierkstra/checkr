import { translatePattern } from "@lib/xsd/utils/xsdPattern.js";
import { fail } from "@lib/xsd/xpath/item.js";

/**
 * The regular expression for a pattern of `matches` or `tokenize` (Functions and Operators, 7.6.1). Unlike a pattern
 * of XSD it has anchors, back-references, quantifiers that take as little as possible, and flags.
 */
export const matchPattern = (pattern: string, flags: string): RegExp => {
  if (/[^smix]/.test(flags)) fail(`The flags "${flags}" are not known`);
  const isMultiline = flags.includes("m");
  const isSpaced = flags.includes("x");
  const dialect = (token: string, previous: string): string | undefined => {
    // JavaScript also ends a line at other characters than a line feed
    if (token === "^") return isMultiline ? String.raw`(?<![^\n])` : "^";
    if (token === "$") return isMultiline ? String.raw`(?![^\n])` : "$";
    if (token === "." && flags.includes("s")) return "[^]";
    if (token === "?" && previous !== "(") return "?";
    if (/^\\[1-9]$/.test(token)) return `(?:${token})`;
    return isSpaced && /^[ \t\r\n]$/.test(token) ? "" : undefined;
  };
  try {
    return new RegExp(translatePattern(pattern, dialect), flags.includes("i") ? "giu" : "gu");
  } catch (error) {
    if (error instanceof SyntaxError) return fail(`The pattern "${pattern}" is not correct`);
    throw error;
  }
};
