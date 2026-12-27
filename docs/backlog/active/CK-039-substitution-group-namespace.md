---
id: CK-039
title: Match substitution group members by namespace
area: validator
priority: P2
status: todo
depends_on: []
required_context: [src/lib/xsd/resolvers/SubstitutionGroupResolver.ts, src/lib/validator/utils/schemaMatch.ts, src/lib/validator/pipeline/steps/unexpectedElements.ts, src/lib/validator/validator.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Members of a substitution group are global, so they are in the target namespace. `allowedSubstitutes` and
`blockedSubstitutes` hold only local names, and are compared with the local name of a child. Measured through `Checkr.validate` on 2026-12-27.
The target namespace has the prefix `p`; `m` is an `xs:boolean` member of the group of `h`:

| Type | Document | Result | Should be |
| --- | --- | --- | --- |
| `ref="h"` | `<p:t><m>true</m></p:t>`, `m` in no namespace | valid | invalid |
| `ref="h"` | `<p:t><q:m>true</q:m></p:t>`, `q` another namespace | valid | invalid |
| `ref="h"`, and a local unqualified `m` of type `xs:int` | `<p:r><m>12</m></p:r>` | `TYPE_MISMATCH` | valid |
| the same | `<p:r><p:m>12</p:m></p:r>` | valid | `TYPE_MISMATCH` |

## Must Follow

- A child is a member of the group only when both its local name and its namespace match.

## Do Not

- Do not compare the names in more than one place: `matchesWithSubstitutes` in `schemaMatch.ts` is that place.

## Deliver

- The rows above fixed, with a test through `Checkr.validate` for each.
- `unexpectedElements.ts` and `validator.ts` using the shared match.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- A blocked member still gives `DERIVATION_BLOCKED`.
- No W3C test that passes today fails.

## Out of Scope

- Identity constraints below a member of a substitution group.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- The W3C test `elemZ020.v` needs this once CK-028 checks `xsd:` types and CK-015 checks the alternatives of a choice.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
