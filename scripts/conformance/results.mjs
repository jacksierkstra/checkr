// Turns one conformance run into a report (see ../lib/report.mjs). Every figure comes from `results`:
//   { run, failed, contributors: [[name, { run, failed }]], skipped: [[reason, count]],
//     failures: [{ set, id, reason }], about: [{ label, text, url? }] }

const LIMIT =
  "The W3C suite records only valid or invalid, not why. So a test can pass for the wrong reason.";

const percentage = ({ run, failed }) => `${run === 0 ? "0.0" : (((run - failed) / run) * 100).toFixed(1)}%`;

export const rate = (tally) => `${tally.run - tally.failed}/${tally.run} (${percentage(tally)})`;

/** Each failing test with its reason: from unreachable.json, or whether the baseline has it. */
export function explainFailures(failures, unreachable, baseline) {
  return Object.entries(failures).flatMap(([set, ids]) =>
    ids.map((id) => {
      const known = baseline[set]?.includes(id) ? "Known failure, in the baseline." : "New failure.";
      return { set, id, reason: unreachable[set]?.[id] ?? known };
    }),
  );
}

const TABLES = [
  {
    title: "Per contributor",
    head: ["Contributor", "Passed"],
    rows: (r) => r.contributors.map(([name, tally]) => [name, rate(tally)]),
  },
  {
    title: "Failing tests",
    head: ["Test set", "Test", "Reason"],
    rows: (r) => r.failures.map(({ set, id, reason }) => [set, id, reason]),
  },
  {
    title: "Not run",
    head: ["Reason", "Tests"],
    rows: (r) => r.skipped,
  },
];

const INTRO = `CI runs <a href="https://github.com/jacksierkstra/checkr">checkr</a> against the
<a href="https://github.com/w3c/xsdtests">W3C XSD test suite</a> and writes this page from the result.`;

export const conformanceReport = (results) => ({
  title: "Checkr: W3C conformance",
  intro: INTRO,
  headline: `XSD 1.0 tests passed: ${rate(results)}`,
  note: LIMIT,
  tables: TABLES.map(({ title, head, rows }) => ({ title, head, rows: rows(results) })),
  about: results.about,
  card: { figure: percentage(results), caption: `${results.run - results.failed} of ${results.run} W3C tests for XSD 1.0 pass.` },
});
