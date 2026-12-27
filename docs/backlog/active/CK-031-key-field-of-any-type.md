---
id: CK-031
title: Reject an xs:key field that selects an element of any type
area: validator
priority: P2
status: todo
depends_on: []
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts, docs/backlog/archive/CK-022-identity-constraint-fields.md]
optional_context: [src/lib/validator/pipeline/steps/identityConstraints.test.ts]
estimate: S
touches_harness: true
---

## Context

A field must select a node with a simple type (Structures, 3.11.4). An element without a type has type `xs:anyType`, which
is a complex type, so it cannot give a key value. `hasValue` in `identityConstraints.ts` only recognises an element with
`complexContent`. Measured through `Checkr.validate` on 2026-12-27, with `k` as the field of the constraint:

| `k` is declared | Constraint | Document | Result | Should be |
| --- | --- | --- | --- | --- |
| without a type | key | `<k/>` | valid | `MISSING_REQUIRED_ELEMENT` |
| `type="xs:anyType"` | key | `<k/>` | valid | `MISSING_REQUIRED_ELEMENT` |
| without a type | unique | `<k/><k/>` | `UNIQUENESS_VIOLATION` | valid |
| `type="xs:anyType"` | unique | `<k/><k/>` | `UNIQUENESS_VIOLATION` | valid |

An `xs:complexType` without `xs:simpleContent` already gives the right result in each row.

## Must Follow

- An empty element of type `xs:anyType`, stated or not, is treated like an empty element with complex content.

## Do Not

- Do not change the result for an element with a simple type: an empty `xs:string` is a value.

## Deliver

- `hasValue` corrected, with a test through `Checkr.validate` for each row above.
- The entry on `xs:field` under "Known Limitations" in `docs/type-system.md` updated.

## Acceptance Criteria

- Every row above gives the right result.
- Two empty `xs:string` fields still give a `UNIQUENESS_VIOLATION`.

## Out of Scope

- An element of any type that has text: its text is still compared.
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
