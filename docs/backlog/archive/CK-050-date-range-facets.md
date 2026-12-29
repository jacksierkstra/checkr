---
id: CK-050
title: Apply range facets to dates, times and durations
area: validator
priority: P1
status: done
depends_on: []
required_context: [docs/type-system.md]
optional_context: []
estimate: M
touches_harness: true
---

## Context

`facetParser.ts` reads a range limit as a number, so a limit on a date, time or duration is dropped or cut off, and the validator only applies
range facets to numeric types. `<xs:maxInclusive value="2002-02-28"/>` therefore accepts `2002-03-01`.

Fixes 872 W3C tests that fail today: every `atomic-*` test in the NIST set, `ST_facets001xx`, and `*_minInclusive*`, `*_maxInclusive*`, `*_minExclusive*` and `*_maxExclusive*` in `DataTypes_w3c.xml`.

## Must Follow

- Compare with `compareValues`. A value that has no certain order with the limit does not fit (Datatypes 1.0, 3.2.7.4).
- Elements, attributes, list items and union members use one function.

## Do Not

- Do not add a test to the W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- Range limits kept as text in `XSDFacets`, and one check for elements and attributes.
- The number of passing tests in `README.md` corrected: it is 37,004 since CK-049.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `2002-03-01` for an `xs:date` with `maxInclusive="2002-02-28"` gives `RANGE_VIOLATION`, on an element and on an attribute.
- `46766021207033324.9` does not fit `minInclusive="46766021207033325"`.
- The W3C tests above pass, and no W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Schemas in several documents (ADR-009).

## Risks

- Breaking: documents or schemas that pass today can be rejected. Say which in the outcome, and release with a `!`.

## Dependencies

Shrinks the W3C baseline (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

`rangeFaults` in `src/lib/validator/utils/rangeFacets.ts` checks the range facets of elements, attributes, list items and union members,
with `compareValues`. `XSDFacets` now holds the limits as text. Tests: `src/lib/core/rangeFacets.test.ts`.

- W3C: 872 tests fixed and none newly failing; 37,004 to 37,876 of 38,098 pass. The whole NIST set passes.
- JavaScript in `dist`: 691,200 to 684,858 bytes (-6.3 kB), measured after `npm run clean`.
- Benchmark: no measurable change for a cold run (10.2 to 10.8 ms, against 10.1 ms).

What would surprise you:

- `P31D` and `P30D` do not fit `minInclusive="P1M"`, because a month can be longer or shorter. The same goes for a time without a timezone
  that is less than 14 hours from a limit with one. `checkFacets` accepts such a pair of facets in a schema, on purpose.
- `expected` and `actual` of a `RANGE_VIOLATION` on an attribute are now text instead of a number. For an element they are new.
- An attribute whose value does not fit its type no longer gets a second error about the range.
- `NumericValue` and the bigint in `parseNumericValue` are gone: decimals are compared as text, floats as numbers.

Release as `feat!:`. Rejected now, and accepted before: a date, time or duration outside the range facets of its type, and a decimal that is
only outside them after more digits than a number holds.
