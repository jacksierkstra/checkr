---
id: CK-021
title: Validate a repeated or optional group reference as a unit
area: xsd
priority: P1
status: done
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

`GroupResolver` turns a reference with an occurrence other than one into an `XSDChoice` with `isSequence`, the form an
inline `xs:sequence` with that occurrence has. `validateSequenceRepetition` from CK-020 checks it unchanged. Tests:
`src/lib/core/groupReferenceUnit.test.ts`, each row inline, through a group, a group in a group and a restriction.
W3C: 5 tests fixed, none newly failing; the baseline is shrunk.

More than the brief lists, because it was needed: `TypeRestrictor` now replaces `children` and `choices` of the base
together. A restriction without choices kept those of the base, so an optional group it leaves out would stay allowed.
This changes inline sequences and choices in a restriction too.

Documents now accepted that were rejected: the position check is lost, as the brief's risk foresaw, because the inline
sequence does not have it either. With `a`, a reference to `c` and `d` with an occurrence of its own, then `b`, these
now pass: `<c/><d/><a/><b/>`, `<a/><b/><c/><d/>` and `<a/><c/><b/><d/>`. In a repeated outer sequence the unit is also
no longer tied to the repetition it stands in. Listed in `docs/type-system.md`.

What would surprise you:

- Next to other alternatives in an `xs:choice`, a reference still expands to loose elements (`Form` in
  `GroupResolver`). A unit would be required next to the alternatives, as inline is today. CK-029 can remove `Form`.
- A reference to an `xs:all` group stays loose too, because a unit has an order. So `minOccurs="0"` still accepts an
  incomplete `xs:all` group.
- A choice inside the group is counted separately from the unit, so which repetition it belongs to is not checked.
  Inline is worse: `parseContainer` drops a choice inside a sequence that has its own occurrence and direct elements,
  so its elements are rejected as unexpected. That predates this brief and has no brief yet.

Release as `fix:`, visible in both directions.
