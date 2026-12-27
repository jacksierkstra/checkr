import { NumericValue } from "@lib/types/xsd.js";

/**
 * Parses a number from a schema facet or a document. An integer beyond 2^53 becomes a bigint, because
 * a number would round it. Numbers and bigints compare exactly with each other. NaN when not a number.
 */
export function parseNumericValue(raw: string): NumericValue {
  const text = raw.trim();
  if (/^[+-]?\d+$/.test(text)) {
    const value = Number(text);
    return Number.isSafeInteger(value) ? value : BigInt(text);
  }
  if (text === "INF") return Infinity;
  if (text === "-INF") return -Infinity;
  return parseFloat(text);
}
