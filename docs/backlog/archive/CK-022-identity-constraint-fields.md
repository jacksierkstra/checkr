---
id: CK-022
title: Apply the field rules of identity constraints
area: validator
priority: P1
status: done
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

`evaluateFieldValues` in `steps/identityConstraints.ts` gives the values of all fields of a node, or `undefined` when a
field has none. Key, unique and keyref all use it. `actual` in the errors now joins several values with `, `.

W3C: 9 tests fixed, none added. The maintainability baseline lost one entry.

**Added beyond the table: `XSDElement.complexContent`.** Once an empty value counts, `idG006` was accepted: its field
selects an empty element with a complex type, which was rejected only because the text was empty. The schema did not
keep whether a type has simple content, so `ParseExtensionStep` now records it, and the merger and restrictor keep it.
An empty element without a simple type has no value. `findDeclaration` finds the declaration; CK-024 can use it.

What would surprise you:

- An element without a simple type that does have text is still compared by that text; XSD calls it an error. Under a
  keyref or unique, an empty one is skipped (`idH006` stays in the baseline).
- An absent attribute with a `default` counts as missing. That was already wrong for a key on that attribute alone; now
  a key on several fields is rejected for it too. No brief yet; it is under "Known Limitations".
- A field that selects several nodes still adds all their values to the list, as before.

Release as `fix:`, visible in both directions.
