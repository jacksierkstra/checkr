---
id: CK-031
title: Reject a field that selects an element without a simple type
area: validator
priority: P2
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts, docs/backlog/archive/CK-022-identity-constraint-fields.md]
optional_context: [src/lib/validator/pipeline/steps/identityConstraints.test.ts]
estimate: S
touches_harness: true
---

## Context

A field of an `xs:key`, `xs:unique` or `xs:keyref` must select a node with a simple type (Structures, 3.11.4). An element without a type has type `xs:anyType`, which
is a complex type, so it cannot give a key value. `hasValue` in `identityConstraints.ts` only recognises an element with
`complexContent`. Measured through `Checkr.validate` on 2026-12-27, with `k` as the field of the constraint:

| `k` is declared | Constraint | Document | Result | Should be |
| --- | --- | --- | --- | --- |
| without a type, or `xs:anyType` | key | `<k/>` | valid | `TYPE_MISMATCH` |
| without a type, or `xs:anyType` | unique | `<k/>` | valid | `TYPE_MISMATCH` |
| an `xs:complexType` without `xs:simpleContent` | unique | `<k/>` | valid | `TYPE_MISMATCH` |
| any of these | key, unique | `<k>1</k>` | valid | `TYPE_MISMATCH` |

Corrected on 2026-12-27: this brief first asked for an empty element to be skipped under an `xs:unique`. The W3C tests
`idF018.i` and `idH006.i` contradict that, as does 3.11.4.

## Must Follow

- An element of type `xs:anyType`, stated or not, is treated like an element with complex content.

## Do Not

- Do not change the result for an element with a simple type: an empty `xs:string` is a value.

## Deliver

- The error above, with a test through `Checkr.validate` for each row above.
- The entry on `xs:field` under "Known Limitations" in `docs/type-system.md` updated.

## Acceptance Criteria

- Every row above gives the right result.
- Two empty `xs:string` fields still give a `UNIQUENESS_VIOLATION`.

## Out of Scope

- An element with an `xsi:type`, which can give it a simple type (CK-030).
- Comparing values by type (CK-024).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`fieldTypeErrors` in `steps/identityConstraints.ts` gives one `TYPE_MISMATCH` for each selected node of which a field
selects an element without a simple type, empty or not. Key, unique and keyref all use it, and such a node is not compared.
This replaces the `MISSING_REQUIRED_ELEMENT` that CK-022 gave under an `xs:key`.

`ParseExtensionStep` now sets `complexContent` on an element of type `xs:anyType`, stated or not. A member of a
substitution group without a type does not get it: its type is that of the head.

An element with an `xsi:type` is left out, because its type is not looked up here. Its text is compared, and an empty one
has no value, so under an `xs:key` it is a `MISSING_REQUIRED_ELEMENT`. CK-030 should replace that.

W3C: 3 tests fixed (`idG005.i`, `idH006.i`, `idK012.i`), none added.

Release as `fix:`: documents that passed may now fail.
