---
id: CK-029
title: Treat what is nested in a choice as an alternative of it
area: xsd
priority: P1
status: todo
depends_on: [CK-020, CK-021]
required_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/validator/validator.ts, src/lib/xsd/resolvers/modules/GroupResolver.ts]
optional_context: [docs/backlog/archive/CK-019-choice-in-group.md, src/lib/validator/pipeline/steps/sequenceRepetition.ts]
estimate: L
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted. `parseContainer` in `nestedElement.ts` stores a sequence or choice
with its own occurrence next to the surrounding choice, so both are required. Measured through `Checkr.validate` on
2026-12-27, with a choice between `a` and the second part:

| Choice between `a` and | Document | Result | Should be |
| --- | --- | --- | --- |
| sequence of `c` and `d`, `maxOccurs="2"` | `<a/>` | `OCCURRENCE_VIOLATION` | valid |
| the same | `<c/><d/>` or `<c/><d/><c/><d/>` | `CHOICE_VIOLATION` | valid |
| the same | `<a/><c/><d/>` | valid | invalid |
| sequence of `c` and `d`, `minOccurs="0"` | nothing, or `<c/><d/>` | `CHOICE_VIOLATION` | valid |
| sequence of `c` and `d` | `<c/>` | valid | invalid: `d` is missing |
| sequence of `c` with `maxOccurs="2"` and `d` | `<c/><c/><d/>` | `CHOICE_VIOLATION` | valid |
| choice of `c` and `d`, `maxOccurs="2"` | `<a/>` or `<c/><d/>` | `CHOICE_VIOLATION` | valid |
| the same | `<a/><c/>` | valid | invalid |
| sequence of `b` and a choice of `c` and `d` | `<a/>` | `CHOICE_VIOLATION` | valid |
| the same | `<a/><c/>` | valid | invalid |
| group reference, group holds the choice of `c` and `d`, `maxOccurs="2"` | `<c/><d/>` | `CHOICE_VIOLATION` | valid |
| group reference, group holds the sequence with `maxOccurs="2"` | `<c/><d/>` | `CHOICE_VIOLATION` | valid |

A choice with a nested `maxOccurs="2"` that stands in a group as a whole gives the same wrong results as inline.

## Must Follow

- Every nested sequence, choice and group reference is one alternative, checked against its own content and occurrence.
- A group reference gives the same result as its content written inline.

## Do Not

- Do not write a second check for repetitions; use the one from CK-020.

## Deliver

- A choice that keeps its nested sequences and choices, and a check that uses them.
- Tests through `Checkr.validate` for each row, inline and through a group.
- The entry "An `xs:choice` does not know everything nested in it" in `docs/type-system.md` is removed.

## Acceptance Criteria

- Every row above gives the right result.
- A repeated choice, and a choice without anything nested in it, keep their results.
- The W3C test `particlesZ036_a.i`, which CK-020 added to the baseline, passes.
- No W3C test that passes today fails.

## Out of Scope

- The value, attributes and children of the chosen alternative (CK-015).
- The position of a choice among its neighbours: `XSDElement` keeps children and choices in separate lists.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- `particlesZ036_a.i` holds thousands of elements: the check must not slow down sharply with the number of children.

## Dependencies

CK-020 and CK-021, which change how sequences and group references are stored. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
