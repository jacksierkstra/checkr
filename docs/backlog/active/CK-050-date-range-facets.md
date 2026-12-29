---
id: CK-050
title: Apply range facets to dates, times and durations
area: validator
priority: P1
status: todo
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
