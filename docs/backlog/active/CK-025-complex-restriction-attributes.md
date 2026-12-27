---
id: CK-025
title: Read the attributes of an xs:complexContent restriction in full
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [src/lib/xsd/pipeline/steps/restriction.ts, src/lib/xsd/pipeline/steps/attributes.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.ts]
optional_context: [src/lib/xsd/pipeline/steps/restriction.test.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.test.ts]
estimate: M
touches_harness: true
---

## Context

Valid documents are rejected and invalid ones accepted, for two reasons:

- `parseRestrictionAttributes` in `restriction.ts` is a second attribute parser. It turns `ref` into an attribute group
  reference and skips inline types and `xs:attributeGroup`.
- `TypeRestrictor` lets the attributes of the restriction replace all those of the base. XSD keeps every base attribute
  that the restriction does not mention, unless it is prohibited (Structures, 3.4.2). A restriction without attributes
  already inherits correctly.

Measured through `Checkr.validate` on 2026-12-27. The base type has optional `b`, `g` and `i`, and a required `q`:

| Restriction declares | Document | Result | Should be |
| --- | --- | --- | --- |
| `b`, required | `<r b="1" q="1"/>` | `ATTRIBUTE_INVALID` for `q` | valid |
| `b`, required | `<r b="1"/>` | valid | `ATTRIBUTE_MISSING` for `q` |
| `ref="g"` (`xs:int`) | `<r q="1" g="x"/>` | only `q` is rejected | only `g` is rejected |
| `ref="g"`, required | `<r q="1"/>` | only `q` is rejected | `ATTRIBUTE_MISSING` for `g` |
| `i` with an inline `maxLength` 2 | `<r q="1" i="abc"/>` | only `q` is rejected | only `i` is rejected |
| `xs:attributeGroup` with a required `g` | `<r q="1"/>` | valid | `ATTRIBUTE_MISSING` for `g` |

## Must Follow

- The attributes of a restriction are read by `ParseAttributesStep`.
- A prohibited attribute is rejected in the document and does not stop other base attributes from being inherited.

## Do Not

- Do not keep a second attribute parser.

## Deliver

- `parseRestrictionAttributes` removed, and base attributes inherited for `xs:complexContent` as for `xs:simpleContent`.
- Tests through `Checkr.validate` for each row above, and unit tests that assert replacement corrected.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- With `b` prohibited, `<r q="1" b="1"/>` is rejected for `b` only, and `<r q="1"/>` is valid.
- A restriction of a restriction gives the same results.

## Out of Scope

- `xs:anyAttribute`: a wildcard is not inherited by a restriction.
- Checking that the restriction is a valid one (CK-013).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- `parseAttribute` gives an attribute without a type `xs:string`; in a restriction, check what the base type declares.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
