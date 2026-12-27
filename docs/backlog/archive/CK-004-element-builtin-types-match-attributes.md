---
id: CK-004
title: Check element values with the shared built-in type rules
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/type.ts, src/lib/validator/builtinTypeCheck.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Two implementations decide whether a value fits an `xs:` built-in type. Attributes use
`isValidBuiltinType` in `src/lib/validator/builtinTypeCheck.ts`; elements use a separate, older `switch` in
`src/lib/validator/pipeline/steps/type.ts`. Fixes recorded as done in the legacy tracker reached only the
first. Measured through `Checkr.validate` on 2026-12-26, for elements:

| Wrongly rejected | Wrongly accepted |
| --- | --- |
| `xs:decimal`: `+1.5`, `.5`, `1.` | `xs:long` and `xs:unsignedLong` out of range |
| `xs:double`, `xs:float`: `INF`, `NaN`, `1.5E3` | `xs:ID`, `xs:IDREF`, `xs:ENTITY`: `1a`; `xs:QName`: `a:b:c` |
| `xs:date`: `2024-01-15Z` | `xs:duration`: `P1YT`; `xs:gYear`: `2024+99:00` |

Facets on elements are also skipped for some bases: `minInclusive` on `xs:int` and `xs:long`,
`maxInclusive` on `xs:positiveInteger`, `totalDigits` on `xs:integer`.

Two faults are in both paths: `+5` is rejected for integer types, and impossible dates such as
`2024-13-45` (`xs:date`) and `--13-45` (`xs:gMonthDay`) are accepted.

## Must Follow

- One implementation of the lexical rules, in `src/lib/validator/builtinTypeCheck.ts`, used by both paths.
- The `xs:NOTATION` check against declared notations stays: it needs the schema, not only the value.

## Do Not

- Do not change error codes: elements keep `TYPE_MISMATCH`, attributes keep `ATTRIBUTE_INVALID`.

## Deliver

- The per-type `switch` in `type.ts` is replaced by a call to the shared check.
- Numeric and digit facets apply to every numeric base type on elements.
- Tests for each case in Context, on elements and on attributes.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- Every value in Context gets the correct result, both as an element and as an attribute.
- Exact 64-bit bounds hold: `9223372036854775807` is a valid `xs:long`, `9223372036854775808` is not.
- `type.ts` holds no lexical rule for a built-in type.

## Out of Scope

- Splitting the rest of `validateType` (CK-005).

## Risks

- Visible to users: documents that passed may now fail, and the reverse. Release as `fix:` and list the types.
- Type-specific message texts become generic. Messages are not a stable API, but some tests may assert on them.
- `parseInt` and `parseFloat` lose precision above 2^53, so range facets on large `xs:long` values need care.

## Dependencies

None. Fixes findings in the maintainability baseline, so it needs `--shrink` (hence `touches_harness`).
Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` as well.

## Verification

- `npx vitest run src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`builtinTypeCheck.ts` holds one table of lexical rules; elements and attributes both use it, and `type.ts` has none left.

- **Dates and times:** month, day (leap years included), time and timezone are range-checked. `24:00:00` is valid.
  Years may be negative or longer than four digits in `xs:date` and `xs:dateTime`, as they already could in `xs:gYear`.
- **Facets on elements:** they apply to every numeric type. Digit facets now follow the value, so a sign and leading or
  trailing zeros do not count. `NaN` fails every range facet.
- **Large numbers:** a range bound beyond 2^53 is a `bigint` in the parsed schema (`NumericValue`), and so is the value
  compared with it. That is why `TypeRegistry` clones with `structuredClone`: `JSON.stringify` throws on a `bigint`.
  Reported `expected` and `actual` stay numbers. Decimals with many digits are still compared as floats.

Two faults outside this brief had to be fixed in part, because correct lexical rules exposed them in seven W3C tests
that had passed for the wrong reason, and the conformance baseline may not grow:

- **CK-011:** a pattern on an element with an atomic type now matches the whole value. This rejects values that passed before.
  Lists, attributes and `constraints.ts` are unchanged, and so is the syntax translation.
- **CK-012:** `PropertyMerger` now carries `totalDigits` and `fractionDigits`. The other missing fields are unchanged.

Not done: attributes still ignore digit facets, and accept `NaN` under a range facet.

For the `fix:` release note, the types whose results change:

- Elements: `xs:decimal`, `xs:float`, `xs:double`, `xs:long`, `xs:unsignedLong`, `xs:ID`, `xs:IDREF`, `xs:IDREFS`,
  `xs:ENTITY`, `xs:ENTITIES`, `xs:QName`, `xs:duration`.
- Elements and attributes: all integer types (`+5`) and all date and time types.
