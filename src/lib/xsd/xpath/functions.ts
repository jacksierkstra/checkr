/** The least and the greatest number of arguments of a function. */
export interface ArgumentCounts {
  least: number;
  greatest: number;
}

/**
 * The functions that checkr supports, each with its least and greatest number of arguments.
 * Without the optional collation: checkr compares by code point only.
 */
const ARGUMENT_COUNTS: [least: number, greatest: number, names: string][] = [
  [0, 0, "true false position last current-date current-dateTime implicit-timezone"],
  [0, 0, "default-collation static-base-uri"],
  [0, 1, "string number string-length normalize-space name local-name namespace-uri root base-uri"],
  [0, 1, "collection"],
  [1, 1, "not boolean data empty exists count distinct-values exactly-one avg min max"],
  [1, 1, "abs round floor ceiling upper-case lower-case node-name in-scope-prefixes doc"],
  [1, 1, "namespace-uri-from-QName"],
  [1, 1, "year-from-date month-from-date day-from-date timezone-from-date"],
  [1, 1, "year-from-dateTime month-from-dateTime day-from-dateTime timezone-from-dateTime"],
  [1, 1, "hours-from-dateTime minutes-from-dateTime seconds-from-dateTime"],
  [1, 1, "hours-from-time minutes-from-time seconds-from-time timezone-from-time"],
  [1, 2, "sum"],
  [2, 2, "starts-with ends-with contains substring-before substring-after string-join index-of"],
  [2, 2, "resolve-QName"],
  [2, 3, "substring matches tokenize"],
  [2, Infinity, "concat"],
];

export const FUNCTIONS = new Map<string, ArgumentCounts>(
  ARGUMENT_COUNTS.flatMap(([least, greatest, names]) =>
    names.split(" ").map((name) => [name, { least, greatest }]),
  ),
);
