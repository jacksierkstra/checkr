---
id: CK-012
title: Keep every facet of a named simple type on elements
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [src/lib/xsd/resolvers/modules/PropertyMerger.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.ts, src/AGENTS.md]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. `mergeTypeDefinition` in `PropertyMerger.ts` copies a fixed list of fields from the named
type to the element, and `length`, `whiteSpace`, `listItemType` and the union fields are not in it. CK-004 added
`totalDigits` and `fractionDigits`. Measured through `Checkr.validate` on 2026-12-27:

| Named type | Value | Result |
| --- | --- | --- |
| `xs:string` with `length` 2 | `abc` | valid (inline: `RANGE_VIOLATION`) |
| list of `xs:int` | `1 x` | valid |
| list of `xs:decimal` with `maxLength` 2 | `1.5 2.5` | rejected: 7 characters counted, not 2 items |

The built-in list types already count items: `xs:NMTOKENS` with `maxLength` 4 accepts `a b c`. `type.ts` and
`constraints.ts` both use `valueLength` now, but still check a length facet twice, so the third row gives two errors.

## Must Follow

- A named type gives the same result as the same type written inline.
- `length`, `minLength` and `maxLength` count items on every list type, `xs:NMTOKENS`, `xs:IDREFS` and `xs:ENTITIES` included.

## Do Not

- Do not add a second place that lists the simple-type fields.

## Deliver

- The missing fields carried through `PropertyMerger`, and through `TypeRestrictor` where they are missing.
- Length facets applied once: `type.ts` and `constraints.ts` both check them today, the latter always in characters.
- Tests through `Checkr.validate` for each row above and for a named union.

## Acceptance Criteria

- Each row above gives the right result, also when the type restricts another named type.

## Out of Scope

- Nested elements with an inline type (CK-007) and attributes (CK-014).
- Range facets on built-in types (CK-004).

## Risks

- Visible to users: documents that passed may now fail, and the reverse. Release as `fix:` and say so.
- Touches `type.ts`: do not run it in parallel with CK-004 or CK-005.

## Dependencies

None. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
