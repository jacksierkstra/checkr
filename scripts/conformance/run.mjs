#!/usr/bin/env node
// Runs the built library (dist/) against the W3C tests for XSD 1.0 and for XSD 1.1, and compares each version with its own
// baseline: baseline.json and baseline-1.1.json.
//
//   npm run conformance                 fail on any difference from the baselines
//   npm run conformance -- --report     pass rates and failure kinds, exit 0
//   npm run conformance -- --shrink     drop fixed tests from the baselines (safe: it can only remove)
//   npm run conformance -- --init       write a baseline from scratch (owner-approved only); needs --xsd-version
//   ... --xsd-version <1.0|1.1>         only that version
//   ... --out <dir>                     also write the result as index.html and summary.md; check only
//   ... --filter <text>                 only test sets whose path contains <text>; check or --report
//
// unreachable.json holds the tests that cannot pass, each with a reason and the versions for which that holds. They count in the pass rate, but are not in
// the baseline. The check fails when one of them starts to pass.
//
// The suite records only valid or invalid, so a test can pass for the wrong reason.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { print } from "../lib/print.mjs";
import { aboutRun, writeReport } from "../lib/report.mjs";
import { conformanceReport, explainFailures, rate } from "./results.mjs";
import { SUITE_COMMIT, fetchSuite, reader, testSets, testsInSet } from "./suite.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const SUITE_DIR = path.join(ROOT, ".cache/xsdtests");
/** The versions of XSD, each with the file of its baseline. */
const BASELINES = new Map([
  ["1.0", "baseline.json"],
  ["1.1", "baseline-1.1.json"],
]);
const UNREACHABLE = path.join(HERE, "unreachable.json");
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

/** Takes the listed tests, { set: { id: reason } }, out of the failures. `passing` has those that did not fail. */
export function setApart(failures, unreachable) {
  const open = Object.entries(failures).map(([set, ids]) => [set, ids.filter((id) => !unreachable[set]?.[id])]);
  const listed = Object.fromEntries(Object.entries(unreachable).map(([set, reasons]) => [set, Object.keys(reasons)]));
  return {
    open: Object.fromEntries(open.filter(([, ids]) => ids.length > 0)),
    passing: compare(failures, listed).fixed,
  };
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

function printSummary(version, { run, failures, skipped }) {
  print(`W3C XSD ${version} tests passed: ${rate({ run, failed: countIds(failures) })}`);
  for (const [reason, n] of byCount(skipped)) print(`  skipped ${n}: ${reason}`);
}

/** The tallies of the test sets, summed by the organisation that wrote them: [[name, { run, failed }]]. */
export function perContributor(perSet) {
  const contributors = new Map();
  for (const [set, t] of perSet) {
    const name = set.split("/")[0];
    const sum = contributors.get(name) ?? { run: 0, failed: 0 };
    contributors.set(name, { run: sum.run + t.run, failed: sum.failed + t.failed });
  }
  return [...contributors];
}

function printReport({ kinds, perSet }) {
  print("\nPer contributor");
  for (const [name, t] of perContributor(perSet)) print(`  ${name}: ${rate(t)}`);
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

function writeBaseline(version, run, failures) {
  const baseline = {
    $comment: `W3C tests for XSD ${version} that checkr fails today. This list may only shrink.`,
    generatedBy: "npm run conformance -- --shrink",
    suiteCommit: SUITE_COMMIT,
    run,
    failures,
  };
  writeFileSync(path.join(HERE, BASELINES.get(version)), JSON.stringify(baseline, null, 1) + "\n");
}

function readBaseline(version) {
  const name = BASELINES.get(version);
  const file = path.join(HERE, name);
  if (!existsSync(file)) throw new Error(`${name} is missing. The owner creates it once with --init --xsd-version ${version}.`);
  const baseline = JSON.parse(readFileSync(file, "utf8"));
  if (baseline.suiteCommit !== SUITE_COMMIT) throw new Error(`${name} was made for another suite commit.`);
  return baseline;
}

const inSets = (bySet, filter) => Object.fromEntries(Object.entries(bySet).filter(([set]) => set.includes(filter)));

/** The listed tests that cannot pass in a version, as { set: { id: reason } }. `versions` of a test is "1.0", "1.1" or "1.0 1.1". */
export function unreachableIn(version, tests) {
  const sets = Object.entries(tests).map(([set, entries]) => {
    const held = Object.entries(entries).filter(([, { versions }]) => versions.split(" ").includes(version));
    return [set, Object.fromEntries(held.map(([id, { reason }]) => [id, reason]))];
  });
  return Object.fromEntries(sets.filter(([, reasons]) => Object.keys(reasons).length > 0));
}

const readUnreachable = (version, filter) =>
  inSets(unreachableIn(version, JSON.parse(readFileSync(UNREACHABLE, "utf8")).tests), filter);

function writeResults(dir, outcomes) {
  const results = {
    versions: outcomes.map(({ version, result: { run, perSet, skipped, failures } }) => ({
      version,
      run,
      failed: countIds(failures),
      contributors: perContributor(perSet),
      skipped: byCount(skipped),
      failures: explainFailures(failures, readUnreachable(version, ""), readBaseline(version).failures),
    })),
    about: aboutRun(process.env, {
      label: "W3C suite commit",
      text: SUITE_COMMIT,
      url: `https://github.com/w3c/xsdtests/tree/${SUITE_COMMIT}`,
    }),
  };
  writeReport(dir, conformanceReport(results));
}

/** Compare with the baseline and print every difference; true when there is none. */
function check({ version, result: { run }, open, passing }, filter) {
  const baseline = readBaseline(version);
  const { added, fixed } = compare(open, inSets(baseline.failures, filter));
  printList(added, `new failure for XSD ${version}`, "Fix them; growing the baseline needs the owner's approval.");
  printList(fixed, `fixed for XSD ${version} but still in the baseline`, "Run `npm run conformance -- --shrink`.");
  printList(passing, `passing test for XSD ${version} in unreachable.json`, "Remove it there.");
  const sameRun = filter !== "" || run === baseline.run;
  if (!sameRun) print(`ERROR ${run} tests ran for XSD ${version}, but its baseline has ${baseline.run}: test selection changed.`);
  return added.length + fixed.length + passing.length === 0 && sameRun;
}

function parseOptions() {
  const { values } = parseArgs({
    options: {
      init: { type: "boolean" },
      shrink: { type: "boolean" },
      report: { type: "boolean" },
      filter: { type: "string", default: "" },
      out: { type: "string" },
      "xsd-version": { type: "string" },
    },
  });
  const modes = ["init", "shrink", "report"].filter((m) => values[m]);
  if (modes.length > 1) throw new Error("use one of --init, --shrink and --report.");
  if (values.filter && (values.init || values.shrink)) throw new Error("--filter cannot be combined with --init or --shrink.");
  const version = values["xsd-version"];
  if (version !== undefined && !BASELINES.has(version)) throw new Error("--xsd-version must be 1.0 or 1.1.");
  if (values.init && !version) throw new Error("--init needs --xsd-version: it writes the baseline of one version.");
  if (values.out && (values.filter || version || modes.length > 0)) throw new Error("--out needs a full check: no other option goes with it.");
  const versions = version ? [version] : [...BASELINES.keys()];
  return { mode: modes[0] ?? "check", filter: values.filter, out: values.out, versions };
}

async function loadLibrary() {
  const load = (file) => import(pathToFileURL(path.join(ROOT, "dist", file)).href);
  const [{ Checkr }, { XMLParserImpl }] = await Promise.all([load("index.js"), load("lib/xml/parser.js")]);
  const parser = new XMLParserImpl();
  const validator = (xsdVersion) => {
    const checkr = new Checkr({ xsdVersion });
    return (xml, xsd) => checkr.validate(xml, xsd);
  };
  return { validator, parse: (xml) => parser.parse(xml) };
}

/** What each mode but the check does with the outcome of one version. */
const MODES = {
  report: ({ result }) => printReport(result),
  init({ version, result, open }) {
    writeBaseline(version, result.run, open);
    print("Baseline written. Commit it with the owner's approval.");
  },
  shrink({ version, open }) {
    const before = readBaseline(version);
    const next = shrink(open, before.failures);
    // `run` stays: a changed selection must keep failing the check.
    writeBaseline(version, before.run, next);
    print(`Baseline shrunk: ${countIds(before.failures)} -> ${countIds(next)} tests.`);
  },
};

/** Runs the chosen mode; true on success. */
async function main() {
  const { mode, filter, out, versions } = parseOptions();
  const { validator, parse } = await loadLibrary();
  if (fetchSuite(SUITE_DIR)) print(`Downloaded the W3C suite to ${path.relative(ROOT, SUITE_DIR)}`);
  const io = { read: reader(SUITE_DIR), parse };
  const sets = testSets(io).filter((set) => set.includes(filter));
  if (sets.length === 0) throw new Error(`no test set matches "${filter}".`);

  const outcomes = versions.map((version) => {
    const tests = (function* () {
      for (const set of sets) yield* testsInSet(set, { ...io, version });
    })();
    const result = runTests(tests, validator(version));
    const outcome = { version, result, ...setApart(result.failures, readUnreachable(version, filter)) };
    printSummary(version, result);
    print(`  failed ${countIds(result.failures)}: ${countIds(outcome.open)} in the baseline or new, the others cannot pass`);
    MODES[mode]?.(outcome);
    return outcome;
  });
  if (mode !== "check") return true;
  // Before the check, so that a regression is in the results too.
  if (out) writeResults(out, outcomes);
  return outcomes.map((outcome) => check(outcome, filter)).every(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = (await main()) ? 0 : 1;
  } catch (error) {
    print(`ERROR ${error.message}`);
    process.exitCode = 1;
  }
}
