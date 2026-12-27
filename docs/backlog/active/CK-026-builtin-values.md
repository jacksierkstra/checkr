---
id: CK-026
title: Accept every valid value of a built-in type
area: validator
priority: P1
status: todo
depends_on: []
required_context: [src/lib/validator/builtinTypeCheck.ts, src/lib/validator/pipeline/steps/type.ts, src/lib/validator/pipeline/steps/attributes.ts]
optional_context: [docs/type-system.md]
estimate: M
touches_harness: true
---

## Context

Valid documents are rejected. Measured through `Checkr.validate` on 2026-12-27, with one element or attribute of the type:

| Type | Value | On an element | On an attribute | Should be |
| --- | --- | --- | --- | --- |
| `xs:integer` with `default="5"` or `fixed="5"` | empty | `TYPE_MISMATCH` | not measured | valid |
| `xs:token` | `a`, two spaces, `b` | `TYPE_MISMATCH` | `ATTRIBUTE_INVALID` | valid |
| `xs:token`, `xs:int` | a space on both sides | valid | `ATTRIBUTE_INVALID` | valid |
| `xs:normalizedString` | `a`, a newline, `b` | `TYPE_MISMATCH` | `ATTRIBUTE_INVALID` | valid |
| `xs:anyURI` | empty | `TYPE_MISMATCH` | valid | valid |
| `xs:NCName` | `d··d` (U+00B7), `Aƻa` (U+01BB) | `TYPE_MISMATCH` | `ATTRIBUTE_INVALID` | valid |
| `xs:gMonth` | `--03--` | `TYPE_MISMATCH` | `ATTRIBUTE_INVALID` | valid |

`--03--` is the notation of the first edition of XSD 1.0, which the W3C suite still expects. The suite hides these
faults, because most of its schemas use the prefix `xsd:`, under which no value is checked (CK-028).

## Must Follow

- Whitespace is normalised by the rule of the type before the value and its facets are checked: `replace` for
  `xs:normalizedString`, `preserve` for `xs:string`, `collapse` for every other built-in type.
- An empty element with a `default` or `fixed` has that value.

## Do Not

- Do not accept an empty value for a type that does not allow it when there is no `default` or `fixed`.

## Deliver

- The seven rows above fixed, elements and attributes through the same rules.
- The name characters of XML 1.0 in `xs:NCName` and the types built on it, and in `xs:Name` and `xs:NMTOKEN`.
- Tests through `Checkr.validate` for each row.

## Acceptance Criteria

- Every row above gives the right result, and `--03` stays valid.
- An empty `xs:integer` without `default` or `fixed` is still a `TYPE_MISMATCH`, as is `1a` as an `xs:NCName`.

## Out of Scope

- Types under another prefix than `xs:` (CK-028).

## Risks

- Visible to users: documents that failed may now pass. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
