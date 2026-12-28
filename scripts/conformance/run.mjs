#!/usr/bin/env node
// Runs the built library (dist/) against the W3C XSD 1.0 tests and compares with baseline.json.
//
//   npm run conformance                 fail on any difference from the baseline
//   npm run conformance -- --report     pass rates and failure kinds, exit 0
//   npm run conformance -- --shrink     drop fixed tests from the baseline (safe: it can only remove)
//   npm run conformance -- --init       write the baseline from scratch (owner-approved only)
//   ... --filter <text>                 only test sets whose path contains <text>; check or --report
//
// The suite records only valid or invalid, so a test can pass for the wrong reason.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { print } from "../lib/print.mjs";
import { SUITE_COMMIT, fetchSuite, reader, testSets, testsInSet } from "./suite.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const SUITE_DIR = path.join(ROOT, ".cache/xsdtests");
const BASELINE = path.join(HERE, "baseline.json");
const MAX_LISTED = 50;

const SCHEMA_REJECTED = ["PARSE_ERROR", "SCHEMA_INVALID"];

/** Whether checkr takes the schema. `<x/>` is well-formed, so a PARSE_ERROR is about the schema. */
function schemaOutcome(schema, validate) {
  try {
    return validate("<x/>", schema.xsd).errors.some((e) => SCHEMA_REJECTED.includes(e.code)) ? "invalid" : "valid";
  } catch (error) {
    return { crash: String(error.message) };
  }
}

/** The way a test fails, or null when checkr gives the expected verdict. */
export function judge(test, validate) {
  const { schema } = test;
  schema.outcome ??= schemaOutcome(schema, validate);
  if (test.kind === "schema") {
    if (schema.outcome.crash) return `crash: ${schema.outcome.crash}`;
    if (schema.outcome === test.expected) return null;
    return test.expected === "valid" ? "valid schema rejected" : "invalid schema accepted";
  }
  // A rejected schema makes every document "invalid"; that is no verdict on the document.
  if (schema.expected === "valid" && schema.outcome === "invalid") return "valid schema rejected";
  try {
    const actual = validate(test.xml, schema.xsd).valid ? "valid" : "invalid";
    if (actual === test.expected) return null;
    return test.expected === "valid" ? "valid document rejected" : "invalid document accepted";
  } catch (error) {
    return `crash: ${error.message}`;
  }
}

/** Failures that are new and baseline entries that no longer fail. Both are { set: [id] } maps. */
export function compare(actual, baseline) {
  const minus = (a, b) =>
    Object.entries(a).flatMap(([set, ids]) => {
      const other = new Set(b[set]);
      return ids.filter((id) => !other.has(id)).map((id) => `${set} | ${id}`);
    });
  return { added: minus(actual, baseline), fixed: minus(baseline, actual) };
}

/** The baseline without its fixed entries. Never adds one. */
export function shrink(actual, baseline) {
  return Object.fromEntries(
    Object.entries(baseline)
      .map(([set, ids]) => [set, ids.filter((id) => actual[set]?.includes(id))])
      .filter(([, ids]) => ids.length > 0),
  );
}

const bump = (counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1);
const byCount = (counts) => [...counts].sort((a, b) => b[1] - a[1]);
const countIds = (failures) => Object.values(failures).reduce((n, ids) => n + ids.length, 0);

/** Judge every test: { run, skipped, kinds, perSet, failures }. */
function runTests(tests, validate) {
  const out = { run: 0, skipped: new Map(), kinds: new Map(), perSet: new Map(), failures: {} };
  for (const test of tests) {
    if (test.skip) {
      bump(out.skipped, test.skip);
      continue;
    }
    const failure = judge(test, validate);
    const tally = out.perSet.get(test.set) ?? { run: 0, failed: 0 };
    out.perSet.set(test.set, tally);
    out.run++;
    tally.run++;
    if (!failure) continue;
    tally.failed++;
    // One line per kind of crash: the pattern inside a regex error differs per test.
    bump(out.kinds, failure.replace(/(Invalid regular expression): .*/s, "$1"));
    (out.failures[test.set] ??= []).push(test.id);
  }
  for (const ids of Object.values(out.failures)) ids.sort();
  return out;
}

const rate = ({ run, failed }) =>
  `${run - failed}/${run} (${run === 0 ? "0.0" : (((run - failed) / run) * 100).toFixed(1)}%)`;

function printSummary({ run, failures, skipped }) {
  print(`W3C XSD 1.0 tests passed: ${rate({ run, failed: countIds(failures) })}`);
  for (const [reason, n] of byCount(skipped)) print(`  skipped ${n}: ${reason}`);
}

function printReport({ kinds, perSet }) {
  const contributors = new Map();
  for (const [set, t] of perSet) {
    const name = set.split("/")[0];
    const sum = contributors.get(name) ?? { run: 0, failed: 0 };
    contributors.set(name, { run: sum.run + t.run, failed: sum.failed + t.failed });
  }
  print("\nPer contributor");
  for (const [name, t] of contributors) print(`  ${name}: ${rate(t)}`);
  print("\nPer test set");
  for (const [set, t] of perSet) print(`  ${set}: ${rate(t)}`);
  print("\nFailures by kind");
  for (const [kind, n] of byCount(kinds)) print(`  ${n}  ${kind}`);
}

function printList(lines, label, advice) {
  if (lines.length === 0) return;
  for (const line of lines.slice(0, MAX_LISTED)) print(`ERROR ${label}: ${line}`);
  if (lines.length > MAX_LISTED) print(`  ... and ${lines.length - MAX_LISTED} more`);
  print(`${lines.length} ${label}. ${advice}`);
}

function writeBaseline(run, failures) {
  const baseline = {
    $comment: "W3C tests that checkr fails today. This list may only shrink.",
    generatedBy: "npm run conformance -- --shrink",
    suiteCommit: SUITE_COMMIT,
    run,
    failures,
  };
  writeFileSync(BASELINE, JSON.stringify(baseline, null, 1) + "\n");
}

function readBaseline() {
  if (!existsSync(BASELINE)) throw new Error("baseline.json is missing. The owner creates it once with --init.");
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  if (baseline.suiteCommit !== SUITE_COMMIT) throw new Error("baseline.json was made for another suite commit.");
  return baseline;
}

/** Compare with the baseline and print every difference; true when there is none. */
function check(result, filter) {
  const baseline = readBaseline();
  const known = Object.fromEntries(Object.entries(baseline.failures).filter(([set]) => set.includes(filter)));
  const { added, fixed } = compare(result.failures, known);
  printList(added, "new failure", "Fix them; growing the baseline needs the owner's approval.");
  printList(fixed, "fixed but still in the baseline", "Run `npm run conformance -- --shrink`.");
  const sameRun = filter !== "" || result.run === baseline.run;
  if (!sameRun) print(`ERROR ${result.run} tests ran, but the baseline has ${baseline.run}: test selection changed.`);
  return added.length === 0 && fixed.length === 0 && sameRun;
}

function parseOptions() {
  const { values } = parseArgs({
    options: {
      init: { type: "boolean" },
      shrink: { type: "boolean" },
      report: { type: "boolean" },
      filter: { type: "string", default: "" },
    },
  });
  const modes = ["init", "shrink", "report"].filter((m) => values[m]);
  if (modes.length > 1) throw new Error("use one of --init, --shrink and --report.");
  if (values.filter && (values.init || values.shrink)) throw new Error("--filter cannot be combined with --init or --shrink.");
  return { mode: modes[0] ?? "check", filter: values.filter };
}

async function loadLibrary() {
  const load = (file) => import(pathToFileURL(path.join(ROOT, "dist", file)).href);
  const [{ Checkr }, { XMLParserImpl }] = await Promise.all([load("index.js"), load("lib/xml/parser.js")]);
  const checkr = new Checkr();
  const parser = new XMLParserImpl();
  return { validate: (xml, xsd) => checkr.validate(xml, xsd), parse: (xml) => parser.parse(xml) };
}

/** Runs the chosen mode; true on success. */
async function main() {
  const { mode, filter } = parseOptions();
  const { validate, parse } = await loadLibrary();
  if (fetchSuite(SUITE_DIR)) print(`Downloaded the W3C suite to ${path.relative(ROOT, SUITE_DIR)}`);
  const io = { read: reader(SUITE_DIR), parse };
  const sets = testSets(io).filter((set) => set.includes(filter));
  if (sets.length === 0) throw new Error(`no test set matches "${filter}".`);

  const result = runTests(
    (function* () {
      for (const set of sets) yield* testsInSet(set, io);
    })(),
    validate,
  );
  printSummary(result);
  if (mode === "report") {
    printReport(result);
    return true;
  }
  if (mode === "init") {
    writeBaseline(result.run, result.failures);
    print("Baseline written. Commit it with the owner's approval.");
    return true;
  }
  if (mode === "shrink") {
    const before = readBaseline();
    const next = shrink(result.failures, before.failures);
    // `run` stays: a changed selection must keep failing the check.
    writeBaseline(before.run, next);
    print(`Baseline shrunk: ${countIds(before.failures)} -> ${countIds(next)} tests.`);
    return true;
  }
  return check(result, filter);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = (await main()) ? 0 : 1;
  } catch (error) {
    print(`ERROR ${error.message}`);
    process.exitCode = 1;
  }
}
