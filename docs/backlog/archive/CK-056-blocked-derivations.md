---
id: CK-056
title: Combine the block of an element and its type in one place
area: validator
priority: P2
status: done
depends_on: []
required_context: [docs/type-system.md]
optional_context: []
estimate: S
---

## Context

`Substitutions.substitutesOf` and `actualType` (`src/lib/validator/xsiType.ts`) both combine the `block` of an element with that of its
type. The first does it for every type, the second only for a complex type. A simple type cannot have a `block`, so
`Definitions.blockOf` gives it the `blockDefault` of the schema. For a complex type `blockOf` also takes `substitution` from
`blockDefault`, which only means something for an element.

Measured on 2026-12-29, with `block=""` on the head, so that the element blocks nothing. The member has a type that restricts the simple type
of the head, or the same complex type as the head:

| `blockDefault` | Simple type, member | Simple type, `xsi:type` | Complex type, member |
| --- | --- | --- | --- |
| none | valid | valid | valid |
| `restriction` | `DERIVATION_BLOCKED` | valid | valid |
| `substitution` | `DERIVATION_BLOCKED` | valid | `DERIVATION_BLOCKED` |
| `#all` | `DERIVATION_BLOCKED` | valid | `DERIVATION_BLOCKED` |

All of them must be valid. Structures 1.0: 3.3.6 (Substitution Group OK, 2.3) and 3.3.4 (4.3) use the `block` of the type only when it is
complex. By 3.4.2, values of `blockDefault` other than `extension` and `restriction` are ignored for a complex type, and `#all`
means those two.

## Must Follow

- An element with `block="substitution"` still passes no members on to the head of its own group (see the outcome of CK-053).

## Do Not

- Do not add a test to the W3C baseline or to `unreachable.json`. If a fix makes a test fail, stop and report which.

## Deliver

- One place in the schema model that says which derivations an element declaration blocks, together with its type. Substitution groups
  and `xsi:type` both use it.
- Tests through `Checkr.validate`. No test covers the effect of `blockDefault` on a document today.

## Acceptance Criteria

- Every case in the table is valid.
- Without a `block` on the head, `blockDefault="restriction"` and `blockDefault="#all"` give `DERIVATION_BLOCKED` for the simple type, for the
  member and for `xsi:type`.
- With `block=""` on the head and `blockDefault="extension"`, a type that extends the complex type of the head gives `DERIVATION_BLOCKED`,
  for a member and for `xsi:type`: the type blocks it.
- With `block=""` on that complex type as well, both are valid.
- No W3C test that passes today fails.

## Out of Scope

- The `block` of a type between that of the member and that of the head. Structures 1.0, 3.3.6 counts it, and `isDerivedFrom` does not look
  at it. Found by reading, not measured.

## Risks

- None known: documents are only accepted more often.

## Dependencies

None.

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

- `Definitions.blockedBy` (`src/lib/xsd/checks/definitions.ts`) says which derivations an element blocks, itself or by its complex type.
  `Substitutions.substitutesOf` uses it, and `Schema.declarationOf` puts it in `ElementDeclaration.block`, where `actualType` reads it.
- `blockOf` stays: it is the block of one node alone. `checkRestrictions` compares it between two elements, and `membersOf` reads it to see
  whether a member passes on its own members.
- What would surprise you: `ElementDeclaration.block` now includes the block of the type, so do not add that again.
- The schema checks use `Substitutions` too. A member that was blocked by mistake now counts in `checkContentModels` and
  `checkRestrictions`, so a schema with such a `blockDefault` can be found ambiguous where it was accepted before. No W3C test changes.
- Left out: the `block` of a type between that of the member and that of the head (see Out of Scope).
