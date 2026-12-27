---
id: CK-030
title: Use xsi:type for values, IDs and identity constraints
area: validator
priority: P2
status: todo
depends_on: [CK-024, CK-027, CK-028]
required_context: [src/lib/validator/pipeline/steps/xsiType.ts, src/lib/validator/pipeline/steps/idSemantics.ts, src/lib/validator/pipeline/steps/identityConstraints.ts]
optional_context: [src/lib/validator/validator.ts]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. `resolveXsiType` ignores a built-in type, and the ID and identity constraint checks look
only at the declared type. Measured through `Checkr.validate` on 2026-12-27:

| Declared type | Document | Result | Should be |
| --- | --- | --- | --- |
| `xs:anySimpleType` | `abc` with `xsi:type="xs:int"` | valid | `TYPE_MISMATCH` |
| `xs:decimal` | `1` with `xsi:type="xs:string"` | valid | `TYPE_MISMATCH`: not derived |
| `xs:anySimpleType` | twice `a` with `xsi:type="xs:ID"` | valid | `DUPLICATE_ID` |
| `B` | `xsi:type="T"`, which adds an `xs:ID` attribute, twice the same ID | valid | `DUPLICATE_ID` |
| `xs:anySimpleType` in an `xs:unique` | `3.0` and `3`, both `xsi:type="xs:decimal"` | valid | `UNIQUENESS_VIOLATION` |

## Must Follow

- The type of an element is the one in its `xsi:type`, in every check that depends on the type.
- The prefix in `xsi:type` is resolved in the document, not compared with `xs` or `xsd`.

## Do Not

- Do not resolve `xsi:type` in more than one place.

## Deliver

- The rows above fixed.
- Tests through `Checkr.validate` for each row, also with another prefix than `xs:`.

## Acceptance Criteria

- Every row above gives the right result.
- A field that selects an element whose `xsi:type` has no simple type gives the `TYPE_MISMATCH` of CK-031, and one whose
  `xsi:type` has a simple type is compared, also when it is empty.
- `abc` with `xsi:type="xs:string"` on an `xs:anySimpleType` stays valid.
- The W3C test `fields00203m2/Negative`, which CK-020 added to the baseline, passes.

## Out of Scope

- Elements matched only by a wildcard.

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.

## Dependencies

CK-024 compares values by type, CK-027 checks derivation from simple types, CK-028 resolves prefixes in the schema.
May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
