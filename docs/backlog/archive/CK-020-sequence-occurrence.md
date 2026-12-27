---
id: CK-020
title: Validate a repeated or optional xs:sequence as a unit
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/validator.ts, src/lib/validator/pipeline/steps/sequenceOrder.ts, src/lib/xsd/pipeline/steps/nestedElement.ts]
optional_context: [src/lib/validator/pipeline/steps/groupOccurrence.test.ts]
estimate: L
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted. An `xs:sequence` with its own `minOccurs` or `maxOccurs`,
nested in another sequence, becomes an `XSDChoice` with `isSequence`. `validateSequenceGroup` only counts how often its
first required element occurs, and the per-element occurrence check counts over the whole parent instead of per
repetition. Measured through `Checkr.validate` on 2026-12-27, with a sequence of required elements `c` and `d`:

| Sequence | Document | Result | Should be |
| --- | --- | --- | --- |
| `maxOccurs="2"` | `<r><c/><d/><c/><d/></r>` | `OCCURRENCE_VIOLATION`, twice | valid |
| `minOccurs="0" maxOccurs="unbounded"` | three times `<c/><d/>` | `OCCURRENCE_VIOLATION`, twice | valid |
| `minOccurs="0"` | `<r><c/></r>` | valid | invalid: `d` is missing |
| `minOccurs="0"` | `<r><d/></r>` | valid | invalid: `c` is missing |
| `minOccurs="0"` | `<r><d/><c/></r>` | valid | invalid: wrong order |

## Must Follow

- Each repetition is checked on its own: required elements, their occurrence and their order.
- The number of repetitions is checked against the `minOccurs` and `maxOccurs` of the sequence.

## Do Not

- Do not change the result of a sequence that occurs exactly once.

## Deliver

- A check that divides the children belonging to the sequence into repetitions, replacing the count of the first
  required element.
- Tests through `Checkr.validate` for each row above, and for a sequence with an optional or repeated element in it.

## Acceptance Criteria

- Every row above gives the right result; a missing element is a `MISSING_REQUIRED_ELEMENT`, a wrong order a
  `SEQUENCE_VIOLATION`.
- Under `maxOccurs="2"`, three repetitions, `<c/><c/><d/><d/>` and `<c/><d/><c/>` are all rejected.
- Under `minOccurs="0"`, `<r/>` and `<r><c/><d/></r>` are valid.

## Out of Scope

- `xs:group` references (CK-021).
- The position of the sequence among its neighbours: `XSDElement` keeps children and choices in separate lists.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- An element name that occurs both in the sequence and next to it can be divided in more than one way.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`steps/sequenceRepetition.ts` divides the children that belong to a sequence with its own occurrence into repetitions.
It follows every possible division, so a name that occurs twice is no problem. `validateSequenceGroup` is gone.
Tests: `src/lib/validator/pipeline/steps/sequenceRepetition.test.ts`.

W3C: 84 tests fixed. The owner approved adding 9 to the baseline on 2026-12-27. All 9 are invalid documents that were
rejected only because of the fault this brief removes:

- `idConstrDefs00302m2_n`, `00302m3_n`, `00302m4_n`, `00402m1_n`, `00403m1_n` and `00501m1_n`: `xsd:ID` is not
  recognised (CK-028).
- `fields00201m2/Negative` and `fields00203m2/Negative`: `3.0` and `3` count as different (CK-024); the second also
  needs `xsi:type` (CK-030).
- `particlesZ036_a.i`: a repeated sequence inside a choice is not an alternative of it (CK-029).

What would surprise you:

- The schema does not keep where the sequence stands among its neighbours. A child that also fits a neighbour or an
  `xs:any` may be left out of the division, so some misplaced children are accepted.
- `<a/>` next to a complete repeated sequence in one choice is now accepted. It was rejected by accident (CK-029).

Release as `fix:`, visible in both directions.
