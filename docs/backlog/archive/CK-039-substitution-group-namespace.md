---
id: CK-039
title: Match substitution group members by namespace
area: validator
priority: P2
status: done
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

`allowedSubstitutes` and `blockedSubstitutes` now hold a name with its namespace, which is always the target namespace.
`matchesWithSubstitutes` compares both, and `unexpectedElements.ts` and `validator.ts` use it. Tests:
`src/lib/core/substitutionNamespace.test.ts`.

What would surprise you:

- The value of a member with a prefix was never checked: `validator.ts` compared the whole tag name. `<p:m>12</p:m>` is now
  a `TYPE_MISMATCH` for a boolean `m`, also without a local `m` next to it.
- `validateChoice` uses the shared match too, so a member of the group of an alternative no longer gives
  `CHOICE_VIOLATION`. Its value is not checked until CK-015.
- A blocked member is also checked against its own declaration, so `DERIVATION_BLOCKED` can come with a second error.

Left out, not in the brief, no brief yet, and listed in `docs/type-system.md`:

- `substitutionGroup="p:h"`, with a prefix, is ignored: `buildMap` uses the name as written. Correct documents are rejected.
- A local element with the name of a head accepts the members of that group: `enrichElement` looks at the name only.

W3C: no test newly fails and none is fixed. The maintainability baseline is shrunk by one finding, in `unexpectedElements.ts`.

Release as `fix:`, visible in both directions.
