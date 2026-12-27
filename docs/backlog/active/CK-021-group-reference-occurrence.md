---
id: CK-021
title: Validate a repeated or optional group reference as a unit
area: xsd
priority: P1
status: todo
depends_on: [CK-018, CK-019, CK-020]
required_context: [src/lib/xsd/resolvers/modules/GroupResolver.ts, src/lib/xsd/pipeline/steps/nestedElement.ts, src/AGENTS.md]
optional_context: [docs/adr/ADR-026-xs-group-attribute-group.md]
estimate: M
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted. `GroupResolver` spreads the occurrence of an `xs:group ref` over
the separate elements of the group, so nothing knows that they belong together. Measured through `Checkr.validate` on
2026-12-27, with a group that is a sequence of required elements `c` and `d`:

| Group reference | Document | Result | Should be |
| --- | --- | --- | --- |
| `maxOccurs="2"` | `<r><c/><d/><c/><d/></r>` | `SEQUENCE_VIOLATION` | valid |
| `maxOccurs="2"` | `<r><c/><c/><d/><d/></r>` | valid | invalid: wrong order |
| `minOccurs="0"` | `<r><c/></r>` | valid | invalid: `d` is missing |
| `minOccurs="0"` | `<r><d/></r>` | valid | invalid: `c` is missing |

## Must Follow

- A reference to a sequence group gives the same error codes as the same `xs:sequence` written inline with that occurrence.

## Do Not

- Do not write a second check for repetitions; use the one CK-020 adds.

## Deliver

- A reference with an occurrence other than one expands to a unit with that occurrence.
- Tests through `Checkr.validate` for each row above, each compared with the inline sequence.

## Acceptance Criteria

- Every row above gives the right result.
- A choice group keeps the results CK-019 lists for `minOccurs="0"` and `maxOccurs="unbounded"`.
- Under `minOccurs="0"`, `<r/>` and `<r><c/><d/></r>` stay valid.

## Out of Scope

- The position of the group among its neighbours: `XSDElement` keeps children and choices in separate lists.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- Today a wrongly placed optional group gives a `SEQUENCE_VIOLATION`, because its elements are in `children`. As a unit in
  `choices` they lose that check. Keep it, or report which documents are now accepted.

## Dependencies

CK-018 and CK-019, which change the same expansion, and CK-020, which adds the check for repetitions.
May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
