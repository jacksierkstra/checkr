// Turns one conformance run into a Markdown summary and an HTML page. Every figure comes from `results`:
//   { run, failed, contributors: [[name, { run, failed }]], skipped: [[reason, count]],
//     failures: [{ set, id, reason }], about: [{ label, text, url? }] }

const LIMIT =
  "The W3C suite records only valid or invalid, not why. So a test can pass for the wrong reason.";

export const rate = ({ run, failed }) =>
  `${run - failed}/${run} (${run === 0 ? "0.0" : (((run - failed) / run) * 100).toFixed(1)}%)`;

/** Each failing test with its reason: from unreachable.json, or whether the baseline has it. */
export function explainFailures(failures, unreachable, baseline) {
  return Object.entries(failures).flatMap(([set, ids]) =>
    ids.map((id) => {
      const known = baseline[set]?.includes(id) ? "Known failure, in the baseline." : "New failure.";
      return { set, id, reason: unreachable[set]?.[id] ?? known };
    }),
  );
}

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ENTITIES[c]);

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

export function toMarkdown(results) {
  const cell = (text) => escape(text).replace(/\|/g, "\\|");
  const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
  const tables = TABLES.map(({ title, head, rows }) =>
    [`### ${title}`, "", row(head), row(head.map(() => "---")), ...rows(results).map(row), ""].join("\n"),
  );
  const about = results.about.map(({ label, text, url }) => `- ${label}: ${url ? `[${text}](${url})` : text}`);
  return [`## W3C XSD 1.0 tests passed: ${rate(results)}`, "", LIMIT, "", ...tables, "### This run", "", ...about, ""].join("\n");
}

const STYLE = `
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem; }
.total { font-size: 1.75rem; font-weight: 600; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; vertical-align: top; padding: .4rem .75rem .4rem 0; border-bottom: 1px solid #8886; }
`;

export function toHtml(results) {
  const row = (tag) => (cells) => `<tr>${cells.map((c) => `<${tag}>${escape(c)}</${tag}>`).join("")}</tr>`;
  const tables = TABLES.map(
    ({ title, head, rows }) =>
      `<h2>${title}</h2>\n<div class="scroll"><table>\n<thead>${row("th")(head)}</thead>\n<tbody>\n${rows(results).map(row("td")).join("\n")}\n</tbody>\n</table></div>`,
  );
  const about = results.about.map(({ label, text, url }) => {
    const value = url ? `<a href="${escape(url)}">${escape(text)}</a>` : escape(text);
    return `<li>${escape(label)}: ${value}</li>`;
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Checkr: W3C conformance</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Checkr: W3C conformance</h1>
<p>CI runs <a href="https://github.com/jacksierkstra/checkr">checkr</a> against the
<a href="https://github.com/w3c/xsdtests">W3C XSD test suite</a> and writes this page from the result.</p>
<p class="total">XSD 1.0 tests passed: ${rate(results)}</p>
<p>${LIMIT}</p>
${tables.join("\n")}
<h2>This run</h2>
<ul>
${about.join("\n")}
</ul>
</body>
</html>
`;
}
