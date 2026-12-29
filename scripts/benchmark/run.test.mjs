// Benchmark tests: node --test scripts/benchmark/run.test.mjs
// They need neither the network nor dist/.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { renderHtml, renderMarkdown } from "../lib/report.mjs";
import { verified } from "./schemas.mjs";
import { compareRounds, quantile } from "./stats.mjs";
import { benchmarkReport } from "./results.mjs";
import { timePairs } from "./timing.mjs";
import { WORKLOADS, verdictProblem } from "./workloads.mjs";

/** A round in which `after` takes `factor` times as long as `before`. */
const round = (factor) => ({ before: [10, 11, 10], after: [10, 11, 10].map((time) => time * factor) });

test("quantile: sorts and interpolates", () => {
  assert.equal(quantile([3, 1, 2], 0.5), 2);
  assert.equal(quantile([4, 1, 2, 3], 0.5), 2.5);
  assert.equal(quantile([5, 1, 2, 3, 4], 0.25), 2);
});

test("compareRounds: labels a clear change in both directions", () => {
  const slower = compareRounds([1.2, 1.1, 1.3].map(round));
  assert.equal(slower.label, "SLOWER");
  assert.ok(Math.abs(slower.change - 0.2) < 1e-9);
  assert.equal(slower.before, 10);
  assert.equal(compareRounds([0.8, 0.9, 0.7].map(round)).label, "faster");
});

test("compareRounds: a small change, or rounds that disagree, is no clear change", () => {
  assert.equal(compareRounds([1.04, 1.03, 1.04].map(round)).label, "no clear change");
  assert.equal(compareRounds([1.1, 0.99, 1.1].map(round)).label, "no clear change");
});

test("timePairs: alternates which version goes first and keeps the minimum number of pairs", () => {
  const order = [];
  const measure = (name) => () => order.push(name);
  const { before, after } = timePairs(measure("b"), measure("a"), 0, 4);
  assert.equal(order.join(""), "baabbaab");
  assert.deepEqual([before.length, after.length], [4, 4]);
});

test("verified: rejects content that is not the pinned one", () => {
  const sha256 = createHash("sha256").update("<a/>").digest("hex");
  assert.equal(verified(Buffer.from("<a/>"), sha256, "a.xsd"), "<a/>");
  assert.throws(() => verified(Buffer.from("<b/>"), sha256, "a.xsd"), /wrong checksum for a\.xsd: expected/);
});

test("workloads: unique names and the same document every time", () => {
  assert.equal(new Set(WORKLOADS.map(({ name }) => name)).size, WORKLOADS.length);
  for (const { name, xml } of WORKLOADS) assert.ok(xml() === xml(), name);
});

test("verdictProblem: compares the number of errors per code", () => {
  const result = (...codes) => ({ valid: codes.length === 0, errors: codes.map((code) => ({ code, message: code })) });
  assert.equal(verdictProblem(result(), {}), null);
  assert.equal(verdictProblem(result("A", "B", "A"), { B: 1, A: 2 }), null);
  assert.match(verdictProblem(result("A"), {}), /expected errors {}, got {"A":1}/);
  assert.match(verdictProblem(result("A"), { A: 2 }), /First error: A/);
});

test("benchmarkReport: counts the results and leaves out an empty table", () => {
  const row = (name, label) => [name, "1 KB", "1 ms", "2 ms", "+100.0%", "+99.0% to +101.0%", label];
  const times = [row("a", "SLOWER"), row("b", "no clear change"), row("c", "not comparable: x")];
  const report = benchmarkReport({ ref: "v1<2", times, memory: [], about: [] });
  const html = renderHtml(report);
  assert.match(html, /Compared with v1&lt;2: 1 slower, 0 faster, 2 without a clear change/);
  assert.match(html, /<td>a<\/td>.*<td>SLOWER<\/td>/);
  assert.doesNotMatch(renderMarkdown(report), /Peak memory\n/);
});
