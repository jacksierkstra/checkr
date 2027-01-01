/** The value of an xs:float or xs:double. NaN when it is not a number. */
export function parseNumericValue(raw: string): number {
  const text = raw.trim();
  if (text === "INF" || text === "+INF") return Infinity;
  if (text === "-INF") return -Infinity;
  return parseFloat(text);
}
