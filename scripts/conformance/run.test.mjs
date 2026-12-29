// Conformance runner tests: node --test scripts/conformance/run.test.mjs
// They need neither the W3C suite nor dist/: jsdom parses the inline metadata.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { JSDOM } from "jsdom";

import { renderHtml, renderMarkdown } from "../lib/report.mjs";
import { conformanceReport, explainFailures } from "./results.mjs";
import { compare, judge, perContributor, setApart, shrink } from "./run.mjs";
import { decode, testSets, testsInSet } from "./suite.mjs";

const { DOMParser } = new JSDOM().window;
const parse = (xml) => new DOMParser().parseFromString(xml, "application/xml");
const NS = 'xmlns="http://www.w3.org/XML/2004/xml-schema-test-suite/" xmlns:xlink="http://www.w3.org/1999/xlink"';
const xsd = (body = "") => `<s:schema xmlns:s="http://www.w3.org/2001/XMLSchema">${body}</s:schema>`;

const FILES = {
  "data/a.xsd": xsd("<!-- <s:import/> -->"),
  "data/import.xsd": xsd("<s:import/>"),
  "data/a.xml": "<a/>",
};
const doc = (href) => `<schemaDocument xlink:href="../data/${href}"/>`;
const VALID = '<expected validity="valid"/>';
const schemaTest = (body, attrs = "") => `<schemaTest name="s" ${attrs}>${body}</schemaTest>`;
const instance = (expected, attrs = "") =>
  `<instanceTest name="i" ${attrs}><instanceDocument xlink:href="../data/a.xml"/>${expected}</instanceTest>`;

/** Tests found in one group, as [id, skip reason or expected validity]. */
function select(groupBody, setAttrs = "") {
  const set = `<testSet ${NS} ${setAttrs}><testGroup name="g">${groupBody}</testGroup></testSet>`;
  const read = (file) => (file === "meta/x.testSet" ? set : (FILES[file] ?? null));
  return [...testsInSet("meta/x.testSet", { read, parse })].map((t) => [t.id, t.skip ?? t.expected]);
}

test("selection: single-document XSD 1.0 tests run; a commented-out import does not matter", () => {
  assert.deepEqual(select(schemaTest(doc("a.xsd") + VALID) + instance('<expected validity="invalid"/>')), [
    ["g/s", "valid"],
    ["g/i", "invalid"],
  ]);
});

test("selection: version is honoured on set, test and expected", () => {
  const schema = schemaTest(doc("a.xsd") + VALID);
  const both = '<expected validity="valid" version="1.0"/><expected validity="invalid" version="1.1"/>';
  assert.deepEqual(select(schema, 'version="1.1"'), [["g/s", "XSD 1.1 only"]]);
  assert.deepEqual(select(schema, 'version="1.0 1.1"'), [["g/s", "valid"]]);
  assert.deepEqual(select(schema + instance(VALID, 'version="1.1"'))[1], ["g/i", "XSD 1.1 only"]);
  assert.deepEqual(select(schema + instance(both))[1], ["g/i", "valid"]);
});

test("selection: every out-of-scope schema is skipped with its reason", () => {
  const reason = (body) => select(body)[0][1];
  assert.match(reason(schemaTest(doc("import.xsd") + VALID)), /^import, include/);
  assert.match(reason(schemaTest(doc("a.xsd") + doc("a.xsd") + VALID)), /^several schema documents/);
  assert.match(reason(schemaTest(doc("gone.xsd") + VALID)), /^file missing/);
  assert.match(reason(instance(VALID)), /^no schema document/);
  assert.match(reason(schemaTest(doc("a.xsd") + '<expected validity="indeterminate"/>')), /^no single expected/);
});

test("selection: repeated test names get distinct ids", () => {
  const ids = select(schemaTest(doc("a.xsd") + VALID) + instance(VALID) + instance(VALID)).map(([id]) => id);
  assert.deepEqual(ids, ["g/s", "g/i", "g/i#2"]);
});

test("suite.xml names the test sets", () => {
  const read = () => `<testSuite ${NS}><testSetRef xlink:href="./m/a.testSet"/></testSuite>`;
  assert.deepEqual(testSets({ read, parse }), ["m/a.testSet"]);
});

test("decode follows the byte order mark, then the declared encoding", () => {
  assert.equal(decode(Buffer.from("\ufeff<é/>", "utf16le")), "<é/>");
  assert.equal(decode(Buffer.from("\ufeff<é/>", "utf16le").swap16()), "<é/>");
  assert.equal(decode(Buffer.from("<é/>")), "<é/>");
  assert.match(decode(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><é/>', "latin1")), /<é\/>$/);
});

const OK = { valid: true, errors: [] };
const INVALID = { valid: false, errors: [{ code: "TYPE_MISMATCH" }] };
const REJECTED = { valid: false, errors: [{ code: "PARSE_ERROR" }] };
const verdict = (kind, expected, validate, schemaExpected = "valid") =>
  judge({ kind, expected, xml: "<a/>", schema: { xsd: "", expected: schemaExpected } }, validate);

test("judge: schema tests look only at whether the schema was taken", () => {
  assert.equal(verdict("schema", "valid", () => INVALID), null);
  assert.equal(verdict("schema", "invalid", () => REJECTED), null);
  assert.equal(verdict("schema", "invalid", () => ({ valid: false, errors: [{ code: "SCHEMA_INVALID" }] })), null);
  assert.equal(verdict("schema", "invalid", () => OK), "invalid schema accepted");
  assert.equal(verdict("schema", "valid", () => REJECTED), "valid schema rejected");
});

test("judge: a rejected valid schema never earns an invalid document a pass", () => {
  assert.equal(verdict("instance", "invalid", () => REJECTED), "valid schema rejected");
  assert.equal(verdict("instance", "invalid", () => INVALID), null);
  assert.equal(verdict("instance", "invalid", () => OK), "invalid document accepted");
  assert.equal(verdict("instance", "valid", () => INVALID), "valid document rejected");
});

test("judge: an exception is a failure, whatever was expected", () => {
  const boom = () => {
    throw new Error("boom");
  };
  for (const kind of ["schema", "instance"])
    for (const expected of ["valid", "invalid"]) assert.equal(verdict(kind, expected, boom), "crash: boom");
});

test("compare reports new and fixed tests; shrink only removes", () => {
  const actual = { a: ["1", "2"], c: ["9"] };
  const baseline = { a: ["1", "3"], b: ["4"] };
  assert.deepEqual(compare(actual, baseline), { added: ["a | 2", "c | 9"], fixed: ["a | 3", "b | 4"] });
  assert.deepEqual(shrink(actual, baseline), { a: ["1"] });
});

test("setApart takes the unreachable tests out of the failures, and reports those that pass", () => {
  const failures = { a: ["1", "2"], b: ["3"] };
  const unreachable = { a: { 1: "why" }, b: { 3: "why", 4: "why" }, c: { 5: "why" } };
  assert.deepEqual(setApart(failures, unreachable), { open: { a: ["2"] }, passing: ["b | 4", "c | 5"] });
  assert.deepEqual(setApart(failures, {}), { open: failures, passing: [] });
});

test("unreachable.json gives a reason for each test, and shares none with the baseline", () => {
  const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
  const { failures } = read("baseline.json");
  for (const [set, reasons] of Object.entries(read("unreachable.json").tests))
    for (const [id, reason] of Object.entries(reasons)) {
      assert.match(reason, /\w+ .+\.$/, id);
      assert.ok(!failures[set]?.includes(id), id);
    }
});

test("perContributor sums the test sets of one contributor", () => {
  const perSet = new Map([
    ["a/x", { run: 3, failed: 1 }],
    ["a/y", { run: 2, failed: 0 }],
    ["b/z", { run: 1, failed: 0 }],
  ]);
  assert.deepEqual(perContributor(perSet), [
    ["a", { run: 5, failed: 1 }],
    ["b", { run: 1, failed: 0 }],
  ]);
});

test("explainFailures tells unreachable, known and new failures apart", () => {
  const reasons = explainFailures({ a: ["1", "2", "3"] }, { a: { 1: "why" } }, { a: ["2"] }).map((f) => f.reason);
  assert.deepEqual(reasons, ["why", "Known failure, in the baseline.", "New failure."]);
});

test("the results show the figures of the run and every failure, escaped", () => {
  const results = {
    run: 4,
    failed: 1,
    contributors: [["a", { run: 4, failed: 1 }]],
    skipped: [["XSD 1.1 only", 7]],
    failures: [{ set: "a/x", id: "g|<i>", reason: "New failure." }],
    about: [{ label: "CI run", text: "42", url: "https://example.org/42" }],
  };
  const html = renderHtml(conformanceReport(results));
  assert.match(html, /passed: 3\/4 \(75\.0%\)/);
  assert.match(html, /<td>XSD 1\.1 only<\/td><td>7<\/td>/);
  assert.match(html, /<td>a\/x<\/td><td>g\|&lt;i&gt;<\/td><td>New failure\.<\/td>/);
  assert.match(html, /<a href="https:\/\/example\.org\/42">42<\/a>/);
  assert.deepEqual(conformanceReport(results).card, { figure: "75.0%", caption: "3 of 4 W3C tests for XSD 1.0 pass." });
  const markdown = renderMarkdown(conformanceReport(results));
  assert.match(markdown, /passed: 3\/4 \(75\.0%\)/);
  assert.match(markdown, /\| a\/x \| g\\\|&lt;i&gt; \| New failure\. \|/);
});
