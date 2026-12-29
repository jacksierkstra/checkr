// Turns one benchmark run into a report (see ../lib/report.mjs). `times` and `memory` are the rows that the run prints.
const NOTE =
  "The change column is what counts: both versions ran in turn on the same machine. The times themselves depend on the machine, so do not " +
  "compare them with those of another run. Peak memory is measured with fixed garbage collector settings, so it is only for comparing too, " +
  "and a small change in the code can move it by a large step.";

const INTRO = `CI compares <a href="https://github.com/jacksierkstra/checkr">checkr</a> with an earlier version of itself on published
schemas: bank statements (camt.053), payment orders (pain.001), Maven POMs and GPX tracks. It writes this page from the result.`;

export const TIME_HEAD = ["Time per validate()", "document", "before", "after", "change", "range per round"];
export const MEMORY_HEAD = ["Peak memory", "document", "before", "after", "change"];

/** Rows end with their label: SLOWER, faster, or anything else for no clear change. */
export function benchmarkReport({ ref, times, memory, about }) {
  const count = (label) => times.filter((cells) => cells.at(-1) === label).length;
  const slower = count("SLOWER");
  const faster = count("faster");
  const unclear = times.length - slower - faster;
  const tables = [
    { title: "Time", head: ["Workload", "Document", "Before", "After", "Change", "Range per round", "Result"], rows: times },
    { title: "Peak memory", head: ["Workload", "Document", "Before", "After", "Change"], rows: memory },
  ];
  return {
    title: "Checkr: benchmark",
    intro: INTRO,
    headline: `Compared with ${ref}: ${slower} slower, ${faster} faster, ${unclear} without a clear change`,
    note: NOTE,
    tables: tables.filter(({ rows }) => rows.length > 0),
    about,
    card: {
      figure: `${slower} slower`,
      caption: `${times.length} workloads compared with ${ref}: ${faster} faster, ${unclear} without a clear change.`,
    },
  };
}
