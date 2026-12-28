---
id: CK-041
title: Normalise whitespace of a union by its member type
area: validator
priority: P2
status: todo
depends_on: []
required_context: [src/lib/validator/pipeline/steps/type.ts, src/lib/validator/pipeline/steps/attributes.ts, src/lib/validator/builtinTypeCheck.ts]
optional_context: []
estimate: S
---

## Context

The enumeration and pattern of a union are checked against the wrong text. An element always trims the value; an
attribute never does. Neither looks at the member type. Measured through `Checkr.validate` on 2026-12-28, with the value
`" 7 "` and a restriction of the union:

| Members | Facet | Element | Attribute | Should be |
| --- | --- | --- | --- | --- |
| `xs:int xs:boolean` | enumeration `7` | valid | `PATTERN_MISMATCH` | valid |
| `xs:int xs:boolean` | pattern `\d` | valid | `PATTERN_MISMATCH` | valid |
| `xs:string` | pattern `\d` | valid | `PATTERN_MISMATCH` | invalid |

## Must Follow

- Datatypes 1.0, 4.3.6: `whiteSpace` does not apply to a union directly. The value is normalised by the `whiteSpace` of
  the member type that accepts it.
- Members are tried in the order of the schema, and the first that accepts the value decides (Datatypes 1.0, 2.5.1.3).

## Do Not

- Do not add a second check of union members: `varietyFaults` is the only one.

## Deliver

- One rule for elements and attributes, with tests through `Checkr.validate` for every row above, for named and inline
  members, and for a member with its own `xs:whiteSpace`.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result, on an element and on an attribute.
- `fixed` on an attribute with a union type compares the values after the same normalising.
- No W3C test that passes today fails.

## Out of Scope

- Lists: they always collapse, and do so today.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.

## Dependencies

None. Found while doing CK-017.

## Verification

- `npx vitest run src/lib/core src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
