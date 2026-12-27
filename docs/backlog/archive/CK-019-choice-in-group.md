---
id: CK-019
title: Keep an xs:choice inside a group a choice
area: xsd
priority: P1
status: done
depends_on: [CK-018]
required_context: [src/lib/xsd/pipeline/parser.ts, src/lib/xsd/resolvers/modules/GroupResolver.ts, src/AGENTS.md]
optional_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, docs/adr/ADR-026-xs-group-attribute-group.md]
estimate: L
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted. `parser.ts` stores a group in `groupsMap` as one flat list: its
children followed by the elements of all its choices. The choice is lost, so its alternatives become a sequence of
required elements. Measured through `Checkr.validate` on 2026-12-27, with `c` and `d` as alternatives, referenced once:

| Group content | Document | Result | Same content inline |
| --- | --- | --- | --- |
| choice | `<r><c/></r>` | `MISSING_REQUIRED_ELEMENT` for `d` | valid |
| choice | `<r><c/><d/></r>` | valid | `CHOICE_VIOLATION` |
| choice | `<r/>` | `MISSING_REQUIRED_ELEMENT`, twice | `CHOICE_VIOLATION` |
| choice with `maxOccurs="unbounded"` | `<r><c/><c/><d/></r>` | `OCCURRENCE_VIOLATION` | valid |
| `a`, then the choice | `<r><a/><c/></r>` | `MISSING_REQUIRED_ELEMENT` for `d` | valid |

The result is the same when the group reference is the direct child of the `xs:complexType`.

## Must Follow

- With a group reference that occurs once, the content of the group gives the same error codes as when it is written inline.
- `XSDSchema.groups` keeps the choices of a group, with their occurrence.

## Do Not

- Do not parse a group with a second container parser; `ParseNestedElementsStep` already reads its choices.

## Deliver

- Group definitions that hold children and choices, and an expansion that adds each to the referencing element.
- The same for a group that references another group.
- Tests through `Checkr.validate` for each row above, each compared with the same content written inline.

## Acceptance Criteria

- Every row above gives the result in its last column.
- These stay as they are today: a choice group referenced with `minOccurs="0"` accepts `<r/>`, one referenced with
  `maxOccurs="unbounded"` accepts `<r><c/><c/><d/></r>`, and one referenced inside an `xs:choice` accepts `<r><c/></r>`
  and rejects `<r><c/><d/></r>`.
- A group that references itself with no element in between, also through a choice, still gives a `PARSE_ERROR`.

## Out of Scope

- Checking the content of the chosen alternative (CK-015).
- The occurrence of elements in a group's sequence (CK-018).
- Repeating a whole sequence group through `maxOccurs` on the reference (CK-021).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- `XSDElement` keeps children and choices in separate lists, so the order between them is not known.
- A choice referenced inside another choice has no nested form in `XSDChoice` today.

## Dependencies

CK-018, which changes how the same expansion combines occurrences.
May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`XSDSchema.groups` now holds the parsed group itself, an `XSDElement` with `children` and `choices`. `GroupResolver`
adds both to the referencing element, also for a group in a group, and multiplies their occurrence with that of the
reference. `groupElements` in `parser.ts` is gone. Tests: `src/lib/core/groupChoice.test.ts`, which runs each row in
a group, in a group in a group, and inline. W3C: 79 tests fixed, none newly failing; the baseline is shrunk.

More than the brief lists, because it was needed:

- Inline choices changed too. Keeping the choice made three W3C tests fail that passed by accident, on constructs that
  also went wrong inline. A choice nested in a choice, without an occurrence of its own, is now folded into the outer
  one. An `xs:sequence` in a choice counts as one selection when its elements are in order (`XSDChoice.sequences`,
  counted by `countSelections` in `validator.ts`).
- An `xs:any` in a group now reaches the referencing element, as "the same as inline" asks.

What would surprise you:

- Next to other alternatives, a group reference in a choice adds its elements to that choice. When the group holds a
  choice with its own occurrence, or a sequence with a choice in it, this differs from inline, where such a choice is
  required next to the others. Copying that would reject documents that are accepted today.
- Elements of a choice in a group are no longer in `children`, so their position is not checked, as inline.
- A sequence in a choice may miss required elements: `<a/>` was accepted before, and `<a/><b/>` without `c` now is too.
- Expansions are cached per reference and per choice. `ElementResolver` recognises recursion by object identity, so do
  not build new elements on each call.

Release as `fix:`, visible in both directions, for groups and for inline choices. Left out: checking the chosen
alternative (CK-015) and repeated or optional references as a unit (CK-021).
