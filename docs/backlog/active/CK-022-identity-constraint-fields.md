---
id: CK-022
title: Apply the field rules of identity constraints
area: validator
priority: P1
status: todo
depends_on: []
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts, docs/backlog/archive/CK-010-identity-constraints-in-node.md]
optional_context: [src/lib/validator/utils/identityPath.ts]
estimate: M
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted. CK-010 replaced the XPath evaluator and left the rules around it.
`collectConstraints` joins the fields of a key but compares each keyref field on its own, and `evaluateFieldValues`
drops empty and absent fields alike. Measured through `Checkr.validate` on 2026-12-27; `k` holds the key or unique
fields, `f` the keyref fields:

| Constraint | Document content | Result | Should be |
| --- | --- | --- | --- |
| key and keyref on `@a`, `@b` | `<k a="1" b="2"/><f a="1" b="2"/>` | `REFERENCE_VIOLATION`, twice | valid |
| key and keyref on `@a`, `@b` | `<k a="1" b="2"/><f a="1"/>` | `REFERENCE_VIOLATION` | valid: an incomplete keyref is not checked |
| key on `@a` | no `k` at all | `MISSING_REQUIRED_ELEMENT` | valid |
| key on `@a`, `@b` | `<k a="1"/>` | valid | invalid: a key needs every field |
| unique on `@a`, `@b` | `<k a="1"/><k a="1"/>` | `UNIQUENESS_VIOLATION` | valid: an incomplete unique is not compared |
| key on `@a` | `<k a=""/>` | `MISSING_REQUIRED_ELEMENT` | valid: an empty value is a value |
| unique on `@a` | `<k a=""/><k a=""/>` | valid | `UNIQUENESS_VIOLATION` |

## Must Follow

- XSD 1.0 Structures, 3.11.4: a node takes part only when every field selects a value; all fields are compared together,
  in order.

## Do Not

- Do not change `selectNodes`; the expressions themselves are evaluated correctly.

## Deliver

- One function that gives the complete list of field values of a node, or none, used by key, unique and keyref.
- Tests through `Checkr.validate` for each row above.
- The matching entry under "Known Limitations" in `docs/type-system.md` updated.

## Acceptance Criteria

- Every row above gives the right result; an incomplete key keeps the code `MISSING_REQUIRED_ELEMENT`.
- A keyref on two fields that matches no key gives one `REFERENCE_VIOLATION`.

## Out of Scope

- Constraints on local elements and keys declared on descendants (CK-023).
- Comparing values by type (CK-024).
- A field that selects more than one node.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
