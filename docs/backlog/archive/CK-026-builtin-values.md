---
id: CK-026
title: Accept every valid value of a built-in type
area: validator
priority: P1
status: done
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

The W3C suite hides these faults, because most of its schemas use the prefix `xsd:`, under which no value is checked (CK-028).

## Must Follow

- Whitespace is normalised by the rule of the type before the value and its facets are checked: `replace` for
  `xs:normalizedString`, `preserve` for `xs:string`, `collapse` for every other built-in type.
- An empty element with a `default` or `fixed` has that value.

## Do Not

- Do not accept an empty value for a type that does not allow it when there is no `default` or `fixed`.

## Deliver

- The six rows above fixed, elements and attributes through the same rules.
- The name characters of XML 1.0 in `xs:NCName` and the types built on it, and in `xs:Name` and `xs:NMTOKEN`.
- Tests through `Checkr.validate` for each row.

## Acceptance Criteria

- Every row above gives the right result. For `xs:gMonth`, `--03` stays valid and `--03--` stays invalid.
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

**Whitespace.** `normalizeValue` in `builtinTypeCheck.ts` applies the `xs:whiteSpace` facet, else the rule of the built-in
type, before the value and its facets are checked. Elements and attributes both use it. `fixed` and enumeration values
are normalised too, and each union member reads the value by its own rule.

**Empty elements.** `elementValue` gives an empty element its `default` or `fixed`. The type check, `xs:ID`, `xs:IDREF` and
the fields of identity constraints use it.

**Names.** `xs:NCName`, `xs:QName`, `xs:Name`, `xs:NMTOKEN` and the types built on them use the name characters of XML 1.0.

**Dropped from the brief:** accepting `--03--` as an `xs:gMonth`. The first edition of XSD 1.0 wrote it that way, but W3C
settled bug 6901 against it: `gMonth_pattern001_1274.v` expects it to be invalid since 2012. `gMonth002_2061.v` and
`gMonth004_2063.v` still expect it to be valid, with status "queried". They pass only because their schemas use the prefix
`xsd:`, so CK-028 will make them fail.

W3C: 24 tests fixed, none added.

**Left out:** the value of an empty attribute is not checked, and a required one that is empty counts as missing. Both are
under "Known Limitations". No brief yet.

Release as `fix:`, visible in both directions. `xs:string` values are no longer trimmed, so `" a "` does not fit the
enumeration value `a` any more.
