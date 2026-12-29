// One round of timings, in a process of its own: node timing.mjs. Reads { entries: { before, after }, afterFirst, tasks }
// from stdin, where a task is { xml, xsd, budget }, and prints the timings of each task as JSON.
import { readFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

import { print } from "../lib/print.mjs";

const WARM_UP_SHARE = 0.25;
/** The time of a task is spread over the round, so that what the computer does for a moment is not all in one task. */
const PASSES = 3;

/** Times both versions in turn, for `budget` ms and at least `minPairs` times. Which one goes first alternates. */
export function timePairs(measureBefore, measureAfter, budget, minPairs) {
  const before = [];
  const after = [];
  const end = performance.now() + budget;
  while (before.length < minPairs || performance.now() < end) {
    if (before.length % 2) {
      after.push(measureAfter());
      before.push(measureBefore());
    } else {
      before.push(measureBefore());
      after.push(measureAfter());
    }
  }
  return { before, after };
}

async function main() {
  const { entries, afterFirst, tasks } = JSON.parse(readFileSync(0, "utf8"));
  const versions = {};
  for (const side of afterFirst ? ["after", "before"] : ["before", "after"]) {
    const { Checkr } = await import(pathToFileURL(entries[side]).href);
    versions[side] = new Checkr();
  }
  const timeTask = ({ xml, xsd }, budget) => {
    const measure = (side) => () => {
      const start = performance.now();
      versions[side].validate(xml, xsd);
      return performance.now() - start;
    };
    return timePairs(measure("before"), measure("after"), budget, 1);
  };
  // All tasks first: they share most code, which gets faster until the engine has optimised it for all of them.
  for (const task of tasks) timeTask(task, task.budget * WARM_UP_SHARE);
  const timings = tasks.map(() => ({ before: [], after: [] }));
  for (let pass = 0; pass < PASSES; pass++) {
    tasks.forEach((task, i) => {
      const { before, after } = timeTask(task, (task.budget * (1 - WARM_UP_SHARE)) / PASSES);
      timings[i].before.push(...before);
      timings[i].after.push(...after);
    });
  }
  print(JSON.stringify(timings));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
