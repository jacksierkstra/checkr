#!/usr/bin/env node
// Writes the front page of the GitHub Pages site: node scripts/site.mjs <dir>. <dir> has the results of CI in w3c/ and
// benchmark/. Results that are missing, because their job failed, get no link.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { print } from "./lib/print.mjs";
import { escape, htmlPage } from "./lib/report.mjs";

const RESULTS = [
  { dir: "w3c", title: "W3C conformance", link: "See every contributor and failing test" },
  { dir: "benchmark", title: "Benchmark", link: "See the time and memory per workload" },
];

const STYLE = `
:root {
  color-scheme: light dark;
  --paper: light-dark(#f6f8f7, #111816); --ink: light-dark(#14211d, #e4ece9); --quiet: light-dark(#53645e, #9bada6);
  --line: light-dark(#cfd9d5, #2c3a35); --card: light-dark(#fff, #18221f); --accent: light-dark(#0b6b50, #5fd0a9);
  --wrong: light-dark(#b3261e, #ff9d94);
  --mono: ui-monospace, "SF Mono", "Cascadia Code", Consolas, monospace;
}
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 60rem; padding: clamp(2rem, 7vw, 5rem) 1.25rem 3rem; background: var(--paper); color: var(--ink); font: 1.0625rem/1.6 system-ui, sans-serif; }
h1 { margin: 0; font: 700 clamp(2.5rem, 8vw, 4rem)/1.05 var(--mono); letter-spacing: -.04em; }
h2 { margin: 0; font-size: 1rem; font-weight: 600; }
a { color: var(--accent); }
a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.lead { max-width: 36rem; margin: 1rem 0 2rem; font-size: 1.25rem; line-height: 1.45; }
pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: .9375rem/1.7 var(--mono); }
.example { padding: 1rem 1.25rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--card); }
.example mark { background: none; color: inherit; text-decoration: underline wavy var(--wrong); text-underline-offset: .3em; }
.example samp { font: inherit; color: var(--wrong); }
.results { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; margin: 2.5rem 0; }
.card { display: flex; flex-direction: column; padding: 1.5rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--card); color: inherit; text-decoration: none; }
a.card:hover { border-color: var(--accent); }
.figure { margin: .5rem 0 .25rem; font-size: 2.5rem; font-weight: 650; line-height: 1.15; font-variant-numeric: tabular-nums; }
.caption { margin: 0 0 1.25rem; color: var(--quiet); }
.more { margin-top: auto; color: var(--accent); text-decoration: underline; }
footer { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; padding-top: 1.5rem; border-top: 1px solid var(--line); }
`;

const EXAMPLE = `<pre class="example"><code>&lt;order&gt;
  &lt;quantity&gt;<mark>0</mark>&lt;/quantity&gt;
&lt;/order&gt;</code>

<samp>Element &lt;quantity&gt; must be a valid xs:positiveInteger, but found "0".</samp></pre>`;

function cardHtml({ dir, title, link, card }) {
  if (!card) {
    return `<div class="card"><h2>${title}</h2><p class="figure">No result</p><p class="caption">The last run of this check failed.</p></div>`;
  }
  return `<a class="card" href="${dir}/"><h2>${title}</h2><p class="figure">${escape(card.figure)}</p>
<p class="caption">${escape(card.caption)}</p><span class="more">${link}</span></a>`;
}

/** `cards` has the card of each result by directory; one that is missing did not run to the end. */
export const frontPage = (cards) =>
  htmlPage({
    title: "Checkr: XSD validation for TypeScript",
    style: STYLE,
    body: `<header>
<h1>Checkr</h1>
<p class="lead">Validates XML documents against XSD 1.0 schemas, in Node.js and the browser.</p>
</header>
<main>
${EXAMPLE}
<div class="results">
${RESULTS.map((result) => cardHtml({ ...result, card: cards[result.dir] })).join("\n")}
</div>
</main>
<footer>
<a href="https://github.com/jacksierkstra/checkr">Source and documentation</a>
<a href="https://www.npmjs.com/package/@jacksierkstra/checkr">npm package</a>
</footer>`,
  });

function readCard(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const site = process.argv[2];
  if (!site) {
    print("ERROR usage: node scripts/site.mjs <dir>");
    process.exitCode = 1;
  } else {
    const cards = Object.fromEntries(RESULTS.map(({ dir }) => [dir, readCard(path.join(site, dir, "card.json"))]));
    writeFileSync(path.join(site, "index.html"), frontPage(cards));
  }
}
