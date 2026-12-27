---
id: CK-030
title: Use xsi:type for values, IDs and identity constraints
area: validator
priority: P2
status: done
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

`resolveXsiType` in `src/lib/validator/pipeline/steps/xsiType.ts` is the only place that reads `xsi:type`. It gives the
declaration that applies to a node, fully resolved, with the errors. The node checks, `idSemantics.ts` and
`identityConstraints.ts` all call it. When the `xsi:type` is not allowed, the ID and identity constraint checks use the
declared type, so a key field of a complex type can then give a second `TYPE_MISMATCH`.

What may surprise:

- The prefix is resolved in the document. `xsi:type="xs:int"` without an `xmlns:xs` is now a `TYPE_MISMATCH`. An existing
  test had such a document as valid; it now declares the prefix.
- Any `xsi:type` on an element with an inline type is rejected, not only a built-in one, because nothing derives from an
  anonymous type. Otherwise `xsi:type="xs:string"` would switch off the checks of the inline type. The new field
  `hasAnonymousType` marks these elements.
- A member type of a union is accepted, as XSD 1.0 says, but not when the union has facets. The W3C test `stZ073b.i` asks
  for that, and its status is `disputed-spec`.
- Identity constraints now also cover the children that an `xsi:type` adds.

Left out, and listed under "Known Limitations" in `docs/type-system.md`: the namespace of a schema type in `xsi:type` is
ignored, and a member of a union inside a declared union is rejected.

W3C: 10 tests fixed, `fields00203m2/Negative` among them, none added. The maintainability baseline lost one entry.

Release as `fix:`: documents that passed may now fail.
