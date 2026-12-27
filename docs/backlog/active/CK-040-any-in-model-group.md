---
id: CK-040
title: Apply the namespace and processContents of an xs:any
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/validator/pipeline/steps/unexpectedElements.ts, src/lib/validator/validator.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. `parseContainer` keeps only `allowAnyChild` of an
`xs:any` in a model group and drops its `namespace` and `processContents`; an `xs:any` can stand nowhere else. The checks in
the validator therefore never run. Measured through `Checkr.validate` on 2026-12-27, with a global `g` of type
`xs:int`; a sequence, a repeated sequence and a choice give the same results:

| Wildcard | Document | Result | Should be |
| --- | --- | --- | --- |
| `namespace="urn:a"` | a child in `urn:c` | valid | `UNEXPECTED_ELEMENT` |
| `processContents="strict"` | `<r><z/></r>` | valid | `UNEXPECTED_ELEMENT` |
| `processContents="lax"` | `<r><g>x</g></r>` | valid | `TYPE_MISMATCH` |
| no `processContents` | `<r><g>x</g></r>` | valid | `TYPE_MISMATCH` |

## Must Follow

- The default of `processContents` is `strict` (Structures, 3.10.2).
- A child that the type declares itself is not checked against the wildcard.
- With more than one `xs:any` in a type, a child is accepted when one of them accepts it.

## Do Not

- Do not reject an element of a namespace whose schema checkr is not given (ADR-009) as undeclared, unless the W3C tests
  ask for it. If they contradict each other, stop and report which.

## Deliver

- The rows above fixed, with tests through `Checkr.validate` in a sequence, a repeated sequence, a choice and a group.
- Lists of URIs, `##targetNamespace` and `##local` in the `namespace` of `xs:any`.
- `xs:any` back in the two lines on wildcards in `README.md`.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- `processContents="skip"` accepts every child whose namespace fits.
- No W3C test that passes today fails.

## Out of Scope

- `xs:anyAttribute` (CK-035).
- Counting an `xs:any` in a choice, which has its own entry under "Known Limitations".

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.
- Not tried yet, so the effect on the W3C tests is unknown.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
