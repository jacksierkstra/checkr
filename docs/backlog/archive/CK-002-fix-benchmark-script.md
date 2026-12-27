---
id: CK-002
title: Make the benchmark script run again
area: benchmark
priority: P3
status: done
depends_on: []
required_context: [src/benchmark/run.ts]
optional_context: []
estimate: S
---

## Context

`npm run benchmark` fails at once with `ReferenceError: __dirname is not defined in ES module scope`
(`src/benchmark/run.ts:7`). The package became ESM-only (ADR-022) and the script was not updated. Nothing
caught it, because the benchmark is excluded from the build, the tests and ESLint.

## Must Follow

- Resolve fixture paths in a way that works on Node.js 18 (`import.meta.dirname` needs a newer version).

## Do Not

- Do not add a dependency.

## Deliver

- `src/benchmark/run.ts` runs under ESM.

## Acceptance Criteria

- `npm run benchmark` exits 0 and prints results.

## Out of Scope

- Changing what the benchmark measures.

## Risks

None known.

## Dependencies

None.

## Verification

- `npm run benchmark`
- `node scripts/agent-check.mjs lint`

## Decision/Outcome

`src/benchmark/run.ts` now builds its fixture locations with `new URL("./fixtures/...", import.meta.url)`,
which `fs.readFileSync` accepts directly and which works on Node.js 18. The `path` import is gone.

- **Left out:** no check was added. `benchmark` stays explicit-only, so a later break again shows only when
  someone runs it.
- **Surprise:** exit 0 alone does not prove a good run. The script catches a rejection with `console.error`
  and ignores the validation result, so look for the printed timings.
