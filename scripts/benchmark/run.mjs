#!/usr/bin/env node
// Compares the speed and memory use of the working copy with those of a commit, on published schemas.
//
//   npm run benchmark                     compare with HEAD, in about 80 seconds
//   npm run benchmark -- --ref <ref>      compare with another commit, tag or branch
//   npm run benchmark -- --filter <text>  only workloads whose name contains <text>
//   npm run benchmark -- --thorough       measure longer, and add a very large document
//   npm run benchmark -- --out <dir>      also write the result as index.html and summary.md
//
// A slower result is reported and does not fail. A wrong verdict of the working copy does.
// Both versions run with the packages that are installed now, so a change of @xmldom/xmldom does not show.
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, promisify } from "node:util";

import { print } from "../lib/print.mjs";
import { aboutRun, writeReport } from "../lib/report.mjs";
import { buildCommit, buildWorkingCopy, resolveCommit } from "./builds.mjs";
import { MEMORY_HEAD, TIME_HEAD, benchmarkReport } from "./results.mjs";
import { loadSchemas } from "./schemas.mjs";
import { compareRounds } from "./stats.mjs";
import { WORKLOADS, verdictProblem } from "./workloads.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const CACHE = path.join(ROOT, ".cache/benchmark");

/** Even, so that each version is loaded first in half of them. */
const ROUNDS = 4;
/** Time per workload in one round. A document above the limit needs more of it for enough pairs. */
const BUDGET_MS = { small: 600, large: 2500 };
const LARGE_BYTES = 100_000;
const THOROUGH_FACTOR = 4;

/**
 * Makes the peak memory repeatable, to about 1%: without these, it depends on when the garbage collector gets a turn.
 * The numbers are therefore for comparing, and not what an application will see.
 */
const REPEATABLE_MEMORY = ["--single-threaded", "--max-semi-space-size=1"];

const execute = promisify(execFile);

/** What a script next to this one prints, as JSON, for a JSON input on stdin. */
async function measureInChild(args, input) {
  const child = execute(process.execPath, args, { cwd: HERE, maxBuffer: 1 << 26 });
  child.child.stdin.on("error", () => {}); // A child that stops early is reported by its exit code
  child.child.stdin.end(JSON.stringify(input));
  return JSON.parse((await child).stdout);
}

/** The rounds of each workload. They run one after the other, because timings disturb each other. */
async function measureTimes(entries, tasks) {
  const perRound = [];
  for (let i = 0; i < ROUNDS; i++) {
    perRound.push(await measureInChild(["timing.mjs"], { entries, afterFirst: i % 2 === 1, tasks }));
  }
  return tasks.map((_, task) => perRound.map((round) => round[task]));
}

const peakMemory = (entry, input) => measureInChild([...REPEATABLE_MEMORY, "memory.mjs", entry], input);

const validate = (checkr, { xml, xsd }) => checkr.validate(xml, xsd);
const percent = (change) => `${change > 0 ? "+" : ""}${(change * 100).toFixed(1)}%`;
const ms = (value) => `${value.toFixed(value < 100 ? 2 : 0)} ms`;
const mb = (bytes) => `${(bytes / 2 ** 20).toFixed(0)} MB`;
const kb = (text) => `${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`;

const NOT_COMPARABLE = "not comparable: the old version gives another verdict";
const WIDTHS = [22, 11, 11, 11, 9, 18];
const row = (...cells) => print(cells.map((cell, i) => (i ? cell.padStart(WIDTHS[i] ?? 0) : cell.padEnd(WIDTHS[0]))).join("  ").trimEnd());

const printed = (cells) => {
  row(...cells);
  return cells;
};

/** Prints the times and returns the printed rows. */
async function printTimes(workloads, { entries, versions, inputs }, factor) {
  const comparable = workloads.filter((w) => !verdictProblem(validate(versions.before, inputs.get(w)), w.errors));
  const budget = ({ xml }) => factor * (xml.length > LARGE_BYTES ? BUDGET_MS.large : BUDGET_MS.small);
  const rounds = await measureTimes(entries, comparable.map((w) => ({ ...inputs.get(w), budget: budget(inputs.get(w)) })));
  row(...TIME_HEAD);
  return workloads.map((workload) => {
    const size = kb(inputs.get(workload).xml);
    const index = comparable.indexOf(workload);
    if (index < 0) {
      return printed([workload.name, size, "", "", "", "", NOT_COMPARABLE]);
    }
    const { before, after, change, range, label } = compareRounds(rounds[index]);
    return printed([workload.name, size, ms(before), ms(after), percent(change), range.map(percent).join(" to "), label]);
  });
}

/** Prints the peak memory and returns the printed rows. Both versions run at once: other work has no influence on it. */
async function printMemory(workloads, { entries, inputs }) {
  row(...MEMORY_HEAD);
  const rows = [];
  for (const workload of workloads) {
    const input = inputs.get(workload);
    const [before, after] = await Promise.all([peakMemory(entries.before, input), peakMemory(entries.after, input)]);
    rows.push(printed([workload.name, kb(input.xml), mb(before), mb(after), percent(after / before - 1)]));
  }
  return rows;
}

function parseOptions() {
  const { values } = parseArgs({
    options: {
      ref: { type: "string", default: "HEAD" },
      filter: { type: "string", default: "" },
      thorough: { type: "boolean", default: false },
      out: { type: "string" },
    },
  });
  return values;
}

/** Loads the schemas and builds both versions at the same time. Nothing is measured yet. */
async function prepare(ref, workloads) {
  const commit = await resolveCommit(ROOT, ref);
  const [xsds, before, after] = await Promise.all([
    loadSchemas(path.join(CACHE, "schemas"), [...new Set(workloads.map(({ schema }) => schema))]),
    buildCommit(ROOT, path.join(CACHE, "builds"), commit),
    buildWorkingCopy(ROOT),
  ]);
  const load = async (entry) => new (await import(pathToFileURL(entry).href)).Checkr();
  return {
    commit,
    entries: { before, after },
    versions: { before: await load(before), after: await load(after) },
    inputs: new Map(workloads.map((workload) => [workload, { xml: workload.xml(), xsd: xsds[workload.schema] }])),
  };
}

/** Runs the benchmark; true when the working copy gives every expected verdict. */
async function main() {
  const { ref, filter, thorough, out } = parseOptions();
  const workloads = WORKLOADS.filter((w) => w.name.includes(filter) && (thorough || !w.thorough));
  if (workloads.length === 0) throw new Error(`no workload matches "${filter}".`);
  const prepared = await prepare(ref, workloads);

  const wrong = workloads.flatMap((workload) => {
    const problem = verdictProblem(validate(prepared.versions.after, prepared.inputs.get(workload)), workload.errors);
    return problem ? [`ERROR ${workload.name}: ${problem}`] : [];
  });
  if (wrong.length > 0) {
    wrong.forEach((line) => print(line));
    return false;
  }

  print(`Before: ${ref} (${prepared.commit.slice(0, 7)}). After: the working copy. Node.js ${process.version}, the same packages for both.\n`);
  const times = await printTimes(workloads, prepared, thorough ? THOROUGH_FACTOR : 1);
  const large = workloads.filter((w) => w.large);
  if (large.length > 0) print();
  const memory = large.length > 0 ? await printMemory(large, prepared) : [];
  if (out) {
    const about = aboutRun(process.env, { label: "Compared with", text: `${ref} (${prepared.commit})` });
    writeReport(out, benchmarkReport({ ref, times, memory, about }));
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = (await main()) ? 0 : 1;
  } catch (error) {
    print(`ERROR ${error.message}`);
    process.exitCode = 1;
  }
}
