// Front page tests: node --test scripts/site.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { frontPage } from "./site.mjs";

test("frontPage: links to results with their figures, and not to missing ones", () => {
  const html = frontPage({ w3c: { figure: "75.0%", caption: "3 of <4>" } });
  assert.match(html, /href="w3c\/".*75\.0%/s);
  assert.match(html, /3 of &lt;4&gt;/);
  assert.doesNotMatch(html, /href="benchmark\/"/);
  assert.match(html, /Benchmark<\/h2><p class="figure">No result/);
});
