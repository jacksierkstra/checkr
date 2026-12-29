---
id: CK-058
title: Benchmark on real-world schemas
area: benchmark
priority: P2
status: done
depends_on: []
required_context: []
optional_context: []
touches_harness: true
estimate: M
---

## Context

The old benchmark validated a 505-byte document once, cold, so it mostly measured startup. The briefs from CK-042 to CK-057 kept noting "no
measurable change" and used one-off measurements next to it. The owner wants a suite that shows whether a change makes checkr
faster or slower on realistic input.

## Must Follow

- Only the public API, so that older commits stay comparable.
- The published schemas are downloaded and pinned by checksum, never committed: not all of them clearly allow redistribution.

## Do Not

- Do not add a dependency or compare with other validators.
- Do not fail on a slower result.

## Deliver

- `scripts/benchmark/`: compares the working copy with a commit on camt.053, pain.001, the Maven POM and GPX. It covers the schema only,
  small, large and invalid documents, and the peak memory for the large ones.
- The old suite, its path aliases and `tsx` removed.
- The benchmark in CI, and its result on GitHub Pages next to the W3C results.

## Acceptance Criteria

- Identical builds give "no clear change" on every row, and an added delay gives "SLOWER".
- A wrong verdict of the working copy, or a schema with another checksum, fails.
- A normal run takes about a minute.

## Out of Scope

- Browsers, caching a schema between calls, and timing internal phases.

## Risks

- Noise can look like a change, or hide a small one.

## Dependencies

None.

## Verification

- `node --test scripts/benchmark/run.test.mjs`
- `node scripts/agent-check.mjs auto`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

- `npm run benchmark` compares the working copy with `HEAD`; `-- --ref <ref>`, `--filter <text>` and `--thorough` change that. It takes about
  80 seconds, a bit more than planned: the shorter set-ups that were tried reported changes between identical builds.
- What would surprise you: within one process, identical code can differ by a few percent however often it is timed. So the timings come from
  four processes, and a change is clear only when all four agree on its sign and it is at least 5%.
- The 5% comes from 8 rounds of identical builds, compared in every combination of 4. The lower quartile of the times gave no false change at
  5% and one in 2.5% of the rows at 3%; the median of the paired differences gave 6.1% at 3%. Smaller effects need `--thorough` and judgement.
- First results, on Node.js 26 (before, identical builds): schema only 17.1 ms (camt.053), 8.2 ms (pain.001), 9.3 ms (Maven POM) and
  2.3 ms (GPX). A small document adds at most 0.7 ms to that. The 1.6 MB camt.053 takes 519 ms and the 1.8 MB GPX 522 ms.
- So for small messages nearly all the time goes to reading the schema, which happens again on every call.
- Peak memory is 191 MB for that camt.053 and 197 MB for the GPX. It is measured with fixed garbage collector settings to make it
  repeatable, so it is for comparing only.
- `tsx` is gone from the dev dependencies; nothing else used it.
- Left out: both versions run with the installed packages, so the benchmark does not show the effect of another `@xmldom/xmldom`.
- CI runs it as a second job of `.github/workflows/conformance.yml`: `main` against the latest release, and a pull request against its base. One
  job publishes both results, because a deployment to GitHub Pages replaces the whole site. The benchmark is at `/checkr/benchmark/`,
  the W3C results are at `/checkr/w3c/`, and `scripts/site.mjs` makes the front page from the figures of both.
- `scripts/lib/report.mjs` renders both results pages; it came out of the results page of the W3C tests.
- Against v1.0.1, the large GPX takes 6% less time, on Node.js 22 and 26; no other row has a clear change.
- Peak memory repeats well, but moves in steps when the garbage collector runs at another moment. For that GPX it is 23% lower on Node.js 26 and
  4.5% higher on Node.js 22. So a difference in memory needs a second look, on another Node.js version or with another document.
