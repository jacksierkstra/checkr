---
id: CK-036
title: Accept mixed content in an element of any type
area: validator
priority: P1
status: todo
depends_on: [CK-030]
required_context: [src/lib/validator/pipeline/steps/mixedContent.ts, src/lib/validator/pipeline/steps/mixedContent.test.ts]
optional_context: []
estimate: S
touches_harness: true
---

## Context

An element without a type has type `xs:anyType`, which allows text next to elements. `validateMixedContent` only looks at
`mixed`, which is not set there. Measured through `Checkr.validate` on 2026-12-27:

| Declaration | Document | Result | Should be |
| --- | --- | --- | --- |
| `<xs:element name="r"/>` | `<r>x<a/>y</r>` | `TYPE_MISMATCH` | valid |
| `<xs:element name="r" type="xs:anyType"/>` | `<r>x<a/>y</r>` | `TYPE_MISMATCH` | valid |
| the first one, on a nested element | `<r><k>x<a/></k></r>` | `TYPE_MISMATCH` | valid |

## Must Follow

- An `xs:complexType` without `mixed="true"` still rejects text next to elements, also when it declares no content.

## Do Not

- Do not decide it on the absence of children alone: an `xs:complexType` with only attributes has none either.

## Deliver

- The rows above fixed, with a test through `Checkr.validate` for each.
- The two unit tests in `mixedContent.test.ts` that leave the type out corrected: they mean a complex type.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- `<r>x<a/></r>` is rejected for a complex type without `mixed`, and for one with only attributes.
- No W3C test that passes today fails.

## Out of Scope

- `processContents` of the content of `xs:anyType`.

## Risks

- Visible to users: documents that failed may now pass. Release as `fix:` and say so.
- `dtZ86723_2246.i` passes today by accident: it has `xsi:type="xs:int"` on an `xs:anyType` element with a child.
  It needs CK-030, which makes that a check against `xs:int`.

## Dependencies

CK-030, see Risks. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
