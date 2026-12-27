---
id: CK-024
title: Compare identity constraint values by type
area: validator
priority: P2
status: done
depends_on: [CK-022, CK-023, CK-028]
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts, src/lib/validator/builtinTypeCheck.ts, src/lib/xsd/utils/numericValue.ts]
optional_context: [docs/backlog/archive/CK-010-identity-constraints-in-node.md]
estimate: L
touches_harness: true
---

## Context

`nodeValue` in `identityConstraints.ts` returns trimmed text, and key, unique and keyref compare that text. XSD compares
values. Measured through `Checkr.validate` on 2026-12-27, with an `xs:decimal` field:

| Constraint | Values | Result | Should be |
| --- | --- | --- | --- |
| unique | `1` and `1.0` | valid | `UNIQUENESS_VIOLATION` |
| key and keyref | key `1`, reference `1.0` | `REFERENCE_VIOLATION` | valid |

## Must Follow

- Two values are equal when they are the same value of the same primitive type. Values of different primitive types are
  never equal.

## Do Not

- Do not compare decimals and large integers as floats.

## Deliver

- The declared type of each field node, found through the resolved schema, and a comparison key made from type and value.
- Numeric types and `xs:boolean`; for date and time types either the comparison or a line under "Known Limitations".
- Tests through `Checkr.validate` for each row above, on attributes and on elements.

## Acceptance Criteria

- Every row above gives the right result, also when the field has a named type derived from `xs:decimal`.
- An `xs:string` field still treats `1` and `1.0` as different.
- The W3C test `fields00201m2/Negative`, which CK-020 added to the baseline, passes.

## Out of Scope

- The type in `xsi:type` (CK-030).
- `xs:QName` values, which need the prefixes of the document.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- A field node reached through a wildcard has no declared type; compare its text.

## Dependencies

CK-022 and CK-023, which change the same code, and CK-028, which recognises types written as `xsd:decimal`. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`valueKey` in `src/lib/validator/utils/valueKey.ts` makes one text of the primitive type and the value of a field, and
key, unique and keyref compare that. `typeAncestry` finds the primitive type, so named types and `xs:simpleContent` work
too. Decimals and integers are compared as text without extra zeros, never as numbers. Error messages still show the
value as the document has it.

`TypeExtender` now sets `derivation` on an element with inline `xs:simpleContent` that extends a named type. Without it
the type of the value was lost.

Left out, and listed under "Known Limitations": dates, times and durations are compared as text. Lists, unions and values
without a known type count as `xs:string`, so they never equal a value of another type.

Two more things follow from comparing values:

- Whitespace follows the type. `" a"` and `"a"` differ as `xs:string` and are equal as `xs:token`; the text used to be trimmed.
- `xs:string` and `xs:anyURI`, or `xs:float` and `xs:double`, are different primitive types, so a keyref between them never matches.

W3C: 8 tests fixed, `fields00201m2/Negative` among them, none added.

Release as `fix:`: documents that passed may now fail, and the other way round.
