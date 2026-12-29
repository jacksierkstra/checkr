// Renders the result of a run as a Markdown summary and an HTML page, in one style for all results that CI publishes.
// A report is { title, headline, note, tables: [{ title, head, rows }], about: [{ label, text, url? }], intro, card }.
// `intro` is HTML, for the page only. `card` is what the front page (../site.mjs) shows: { figure, caption }.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const PACKAGE = new URL("../../package.json", import.meta.url);

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ENTITIES[c]);

const STYLE = `
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem; }
.total { font-size: 1.75rem; font-weight: 600; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; vertical-align: top; padding: .4rem .75rem .4rem 0; border-bottom: 1px solid #8886; }
`;

/** What was measured, and with what. CI sets the GITHUB_ variables. `extra` goes after the version of checkr. */
export function aboutRun({ GITHUB_SHA: sha, GITHUB_RUN_ID: runId, GITHUB_REPOSITORY: repo }, extra) {
  const { version } = JSON.parse(readFileSync(PACKAGE, "utf8"));
  const about = [
    { label: "Date", text: new Date().toISOString().slice(0, 10) },
    { label: "checkr", text: version },
    extra,
    { label: "Node.js", text: process.version },
  ];
  if (!runId) return about;
  const home = `https://github.com/${repo}`;
  return [
    ...about,
    { label: "checkr commit", text: sha, url: `${home}/commit/${sha}` },
    { label: "CI run", text: runId, url: `${home}/actions/runs/${runId}` },
  ];
}

export function renderMarkdown({ headline, note, tables, about }) {
  const cell = (text) => escape(text).replace(/\|/g, "\\|");
  const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
  const sections = tables.map(({ title, head, rows }) =>
    [`### ${title}`, "", row(head), row(head.map(() => "---")), ...rows.map(row), ""].join("\n"),
  );
  const facts = about.map(({ label, text, url }) => `- ${label}: ${url ? `[${text}](${url})` : text}`);
  return [`## ${headline}`, "", note, "", ...sections, "### This run", "", ...facts, ""].join("\n");
}

export const htmlPage = ({ title, style, body }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${style}</style>
</head>
<body>
${body}
</body>
</html>
`;

export function renderHtml({ title, intro, headline, note, tables, about }) {
  const row = (tag) => (cells) => `<tr>${cells.map((c) => `<${tag}>${escape(c)}</${tag}>`).join("")}</tr>`;
  const sections = tables.map(
    ({ title: heading, head, rows }) =>
      `<h2>${escape(heading)}</h2>\n<div class="scroll"><table>\n<thead>${row("th")(head)}</thead>\n<tbody>\n${rows.map(row("td")).join("\n")}\n</tbody>\n</table></div>`,
  );
  const facts = about.map(({ label, text, url }) => {
    const value = url ? `<a href="${escape(url)}">${escape(text)}</a>` : escape(text);
    return `<li>${escape(label)}: ${value}</li>`;
  });
  return htmlPage({
    title,
    style: STYLE,
    body: `<p><a href="../">Checkr</a></p>
<h1>${escape(title)}</h1>
<p>${intro}</p>
<p class="total">${escape(headline)}</p>
<p>${escape(note)}</p>
${sections.join("\n")}
<h2>This run</h2>
<ul>
${facts.join("\n")}
</ul>`,
  });
}

/** Writes the report to `dir` as index.html and summary.md, and its card as card.json. */
export function writeReport(dir, report) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.html"), renderHtml(report));
  writeFileSync(path.join(dir, "summary.md"), renderMarkdown(report));
  writeFileSync(path.join(dir, "card.json"), JSON.stringify(report.card));
}
