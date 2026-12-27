---
id: CK-018
title: Keep the occurrence of elements inside a group
area: xsd
priority: P1
status: todo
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
