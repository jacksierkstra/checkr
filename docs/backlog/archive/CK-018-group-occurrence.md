---
id: CK-018
title: Keep the occurrence of elements inside a group
area: xsd
priority: P1
status: done
depends_on: []
required_context: [src/lib/xsd/resolvers/modules/GroupResolver.ts, src/lib/xsd/pipeline/steps/nestedElement.ts, src/AGENTS.md]
optional_context: [docs/adr/ADR-026-xs-group-attribute-group.md]
estimate: M
touches_harness: true
---

## Context

Valid documents are rejected. `expandGroup` in `GroupResolver.ts` gives every element of a group the `minOccurs` and
`maxOccurs` of the `xs:group ref`. `ParseNestedElementsStep` always sets those, to 1 by default, so the element's own
values are never used. Measured through `Checkr.validate` on 2026-12-27, with a group that is a sequence of `c` and an
optional `d`:

| Group reference | Element `c` | Document | Result | Should be |
| --- | --- | --- | --- | --- |
| default | `minOccurs="0"` | `<r/>` | `MISSING_REQUIRED_ELEMENT`, twice | valid |
| default | default | `<r><c/></r>` | `MISSING_REQUIRED_ELEMENT` for `d` | valid |
| default | `maxOccurs="2"` | `<r><c/><c/><d/></r>` | `OCCURRENCE_VIOLATION` | valid |
| default | `maxOccurs="unbounded"` | `<r><c/><c/><d/></r>` | `OCCURRENCE_VIOLATION` | valid |

## Must Follow

- With a group reference that occurs once, an element behaves as if it were written in place of the reference.
- An optional group reference still accepts a document without any of the group's elements.

## Do Not

- Do not mutate the elements in `schema.groups`; one group can be referenced with different occurrences.

## Deliver

- Expansion that combines the occurrence of the reference with that of the element, `unbounded` included.
- Tests through `Checkr.validate` for each row above, for an optional reference, and for a group used by two references
  with different occurrences.

## Acceptance Criteria

- Every row above is valid.
- With a default reference and a default `c`, `<r/>` is still rejected with `MISSING_REQUIRED_ELEMENT`.

## Out of Scope

- A group that holds an `xs:choice` (CK-019).
- A repeated group reference: `<c/><d/><c/><d/>` under `maxOccurs="2"` gives a `SEQUENCE_VIOLATION`. (CK-021)
- An optional reference with only some of the required elements present: `<r><d/></r>` is accepted without `c`. (CK-021)

## Risks

- Visible to users: rejected documents may now pass. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`GroupResolver.expandGroup` now multiplies the occurrence of the reference with that of the element. `unbounded` times
anything is `unbounded`, except that zero stays zero. The elements in `schema.groups` are still copied, never changed.
Tests: `src/lib/core/groupOccurrence.test.ts`. W3C: 7 tests fixed, none newly failing; the baseline is shrunk.

What would surprise you:

- The alternatives of an `xs:choice` parse with `minOccurs` 0. A group is stored as a flat list without the choice, so
  multiplying alone made every alternative optional: `<r/>` passed, and 14 invalid W3C documents with it. `groupElements`
  in `parser.ts` therefore stores alternatives with an occurrence of 1, which keeps their old results. CK-019 must
  remove it when it stores the choice itself.
- An `xs:sequence` in a group with an occurrence of its own is still flattened: its elements keep their own occurrence,
  but that of the sequence is lost, as before.

Release as `fix:`; documents that were rejected may now pass. Documents with too few or too many of an element whose own
occurrence is higher than 1 may now fail.

Left out:

- A group reference directly inside another group is not expanded: valid documents get `MISSING_REQUIRED_ELEMENT` with
  the name of the inner group. That predates this brief; CK-019 delivers it.
- Choice groups (CK-019), and repeated or optional references as a unit (CK-021).
