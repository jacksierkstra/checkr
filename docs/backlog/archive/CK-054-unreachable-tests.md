---
id: CK-054
title: List the W3C tests that cannot pass, with the reason
area: harness
priority: P3
status: done
depends_on: [CK-051, CK-052, CK-053]
required_context: [docs/type-system.md]
optional_context: []
estimate: S
touches_harness: true
---

## Context

These tests cannot reasonably pass. 18 need the characters of an older Unicode version, 12 contradict other tests on missing references (ADR-034), 5 are about the
exception for restrictions in ADR-034, 3 need a schema that only the document names (ADR-009), and 2 use the old notation of `xs:gMonth`. In the baseline they look like work to do.

Fixes 40 W3C tests that fail today (listed, not fixed): `targetns00101m/targetNS00101m1_p`, `attgD034/attgD034.v`, `ctL021/ctL021.v`, `gMonth002_2061/gMonth002_2061.v`,
`gMonth004_2063/gMonth004_2063.v`, `elemZ026/elemZ026`, `particlesHa161/particlesHa161`, `particlesK006/particlesK006`,
`particlesV020/particlesV020`, `particlesZ001/particlesZ001.i`, `reJ11/reJ11.i`, `reJ13/reJ13.i`, `reJ19/reJ19.i`,
`reJ21/reJ21.i`, `reJ23/reJ23.i`, `reJ25/reJ25.i`, `reJ29/reJ29.i`, `reJ31/reJ31.i`, `reJ33/reJ33.i`,
`reJ35/reJ35.i`, `reJ61/reJ61.i`, `reJ69/reJ69.i`, `reJ75/reJ75.i`, `reJ77/reJ77.i`, `reS21/reS21.i`,
`reS42/reS42.i`, `reT63/reT63.i`, `reT84/reT84.i`, `missing001/missing001.n1.xml`, `missing001/missing001.v1.xml`,
`missing001/missing001.xsd`, `missing002/missing001.n1.xml`, `missing002/missing001.v1.xml`, `missing002/missing001.xsd`,
`missing003/missing003.n1.xml`, `missing003/missing003.v1.xml`, `missing003/missing003.xsd`, `missing006/missing006.n1.xml`,
`missing006/missing006.v1.xml`, `missing006/missing006.xsd`.

## Must Follow

- They keep counting as failures in the pass rate.
- The owner approved moving them out of `baseline.json` on 2026-12-29. No other test may be added without approval. The same day the owner also approved
  `attP031.i` and `ST_targetNS00101m2_n`.

## Do Not

- Do not add a test to the W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `scripts/conformance/unreachable.json`, with a reason for each test, read by `run.mjs`.
- Tests in `scripts/conformance/run.test.mjs`.

## Acceptance Criteria

- `npm run conformance` fails when a test in the list starts to pass.
- `baseline.json` has no failures left.
- The runner reports the listed tests apart from the baseline.

## Out of Scope

- Schemas in several documents (ADR-009).

## Risks

- A list that hides real failures: each entry needs a reason.

## Dependencies

CK-051, CK-052, CK-053. Shrinks the W3C baseline (hence `touches_harness`).

## Verification

- `node scripts/agent-check.mjs harness-tests`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`scripts/conformance/unreachable.json` has the tests that cannot pass, with a reason each. `setApart` in `run.mjs` takes them out of the failures before the
comparison with the baseline.

- 40 tests are listed. `baseline.json` has no failures left. 38,058 of 38,098 tests pass (99.9%), and the listed ones count as failures.
- The list differs from the one above. `attgD034.v` and `ctL021.v` pass since CK-051, because a strict wildcard accepts a name in a namespace for
  which the document names a schema. `attP031.i` and `ST_targetNS00101m2_n` were added, with the approval of the owner.
- The check fails when a listed test passes, and `--shrink` and `--init` never write a listed test to the baseline.

The library did not change. Release as `chore:`, so it gives no new version.
