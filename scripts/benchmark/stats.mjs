// Statistics for two versions that were timed in turn, in several rounds.
//
// Each round is a process of its own. Within one process the engine can happen to optimise one version better, which
// makes identical code differ by a few percent however often it is timed. That differs per process, so rounds show it.

/** Eight rounds of identical builds (CK-058) gave no change above this in any four of them; at 3%, 1 row in 40 had one. */
const MIN_CHANGE = 0.05;

/** The value below which a share `q` of the values lies, interpolated. */
export function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

const median = (values) => quantile(values, 0.5);

/** The time of a run without bad luck: a pause of the garbage collector hits one version or the other by chance. */
const typical = (times) => quantile(times, 0.25);

function label(change, [low, high]) {
  if (Math.abs(change) < MIN_CHANGE || (low <= 0 && high >= 0)) return "no clear change";
  return change > 0 ? "SLOWER" : "faster";
}

/**
 * Compares rounds of { before, after }, each a list of times. A change of 0.1 is 10% slower. `range` has the lowest and
 * highest change of a round; a change is clear when it is large enough and all rounds agree on its sign.
 */
export function compareRounds(rounds) {
  const times = rounds.map(({ before, after }) => ({ before: typical(before), after: typical(after) }));
  const changes = times.map(({ before, after }) => after / before - 1);
  const change = median(changes);
  const range = [Math.min(...changes), Math.max(...changes)];
  const side = (name) => median(times.map((round) => round[name]));
  return { before: side("before"), after: side("after"), change, range, label: label(change, range) };
}
