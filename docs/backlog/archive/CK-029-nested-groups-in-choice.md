---
id: CK-029
title: Treat what is nested in a choice as an alternative of it
area: xsd
priority: P1
status: done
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

`XSDChoice.elements` still lists every element, now also those of nested groups. `parts` says where they stand, as a
tree of indexes into `elements`; it is only set when a group is nested. `canDivide` in `sequenceRepetition.ts`, the
check from CK-020, now follows that tree, so there is one check for repeated sequences and choices with something
nested. A choice without anything nested is still counted in `validator.ts`. An `xs:group` definition keeps its
content in order in `content`, and `Form` in `GroupResolver` is gone. Tests: `src/lib/core/choiceNesting.test.ts`.

W3C: 8 tests fixed, `particlesZ036_a.i` included, none newly failing. Both the W3C and the maintainability baseline
are shrunk.

More than the brief lists, because it is the same tree: a choice inside a repeated or optional sequence is no longer
dropped, and is checked per repetition, inline and through a group reference.

What would surprise you:

- The schema does not say which children an `xs:any` takes. As an alternative next to or inside a nested group it
  makes the choice optional, so an empty element is then accepted. Listed in `docs/type-system.md`.
- Only a repeated or optional nested sequence has its values checked, as before. The rest waits for CK-015, which can
  delete `repeatedMembers` in `validator.ts`.
- A sequence with a group nested in it always gives `SEQUENCE_VIOLATION`, also when an element is missing.
- An element in a choice now keeps the `minOccurs` it declares; the parser used to store 0 for the default.

Release as `fix:`, visible in both directions.
