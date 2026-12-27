---
id: CK-038
title: Accept an element name that a type declares more than once
area: validator
priority: P1
status: todo
depends_on: []
required_context: [src/lib/validator/validator.ts, src/lib/validator/pipeline/steps/occurence.ts, src/lib/validator/pipeline/steps/sequenceOrder.ts, src/lib/validator/pipeline/steps/sequenceRepetition.ts]
optional_context: [docs/backlog/archive/CK-020-sequence-occurrence.md]
estimate: L
touches_harness: true
---

## Context

Correct documents are rejected. Each declaration is checked against every child with its name, so two declarations of one
name each count all of them. Measured through `Checkr.validate` on 2026-12-27:

| Sequence | Document | Result | Should be |
| --- | --- | --- | --- |
| `f`, `m`, `f` | `<f/><m/><f/>` | `SEQUENCE_VIOLATION`, `OCCURRENCE_VIOLATION` twice | valid |
| `f`, then an optional sequence with `f` (`maxOccurs="2"`) | two or three times `<f/>` | `OCCURRENCE_VIOLATION` | valid |
| the same | four times `<f/>` | `OCCURRENCE_VIOLATION` | invalid |

## Must Follow

- XSD requires declarations with the same name in one content model to have the same type (Structures, 3.8.6), so the
  content of an element can be checked against any of them, once.
- Which declaration a child belongs to follows from its position.

## Do Not

- Do not add up the occurrences of the declarations and leave it at that: `f`, `m`, `f` must still reject `<f/><f/><m/>`.

## Deliver

- The rows above, with a test through `Checkr.validate` for each.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- For `f`, `m`, `f`, the documents `<f/><m/>` and `<f/><f/><m/>` are rejected.
- An invalid value in a repeated name is reported once.
- No W3C test that passes today fails.

## Out of Scope

- Names that differ in namespace: those are different names.
- The position of a repeated or optional sequence among its neighbours, which has its own entry under "Known Limitations".

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- The W3C test `particlesQ024.v` needs this once CK-015 checks the alternatives of a choice.
- `sequenceRepetition.ts` already divides children over a nested sequence. Extend that rather than add a second matcher.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
