---
id: CK-045
title: Reject a schema with facets that do not fit
area: xsd
priority: P2
status: done
depends_on: [CK-042]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/utils/builtinTypeCheck.ts, src/lib/xsd/pipeline/steps/facetParser.ts]
optional_context: []
estimate: L
touches_harness: true
---

## Context

Facets are taken as written: `minInclusive` above `maxInclusive`, `length="-1"` and `fractionDigits` on an `xs:string` are all
accepted. Decision: ADR-034.

## Must Follow

- The rules are the "Constraints on ... Schema Components" of each facet in Datatypes 1.0, 4.3.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for a facet that the base type does not have, a value that is not valid for the base type, two facets that
  contradict each other, a facet that is wider than that of the base, and a change to a facet with `fixed="true"`.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- Each of the three examples in Context gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.

## Dependencies

CK-042. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

`checkFacets` in `src/lib/xsd/checks/facets.ts` runs when `checkStructure` and `checkNames` find nothing. It walks each
`xs:restriction` with the type that it derives from (`src/lib/xsd/checks/simpleType.ts`) and one table of how the facets relate.
`src/lib/xsd/utils/compareValues.ts` orders the values, dates and durations too. Tests: `src/lib/core/schemaFacets.test.ts`.

- W3C: 468 tests fixed and none newly failing; 36,097 to 36,565 of 38,098 pass.
- JavaScript in `dist`: 509,272 to 560,924 bytes (+51.7 kB), measured after `npm run clean`.
- Benchmark: no measurable change for a cold run (about 8.7 ms). Repeated calls take about 0.246 ms instead of 0.243 ms, but its
  schema has few facets. A schema with 40 restrictions takes 0.15 ms per call for this check, of 1.38 ms in all.

What would surprise you:

- `length` with `minLength` or `maxLength` in one step is an error, unless the base type has the same `minLength` or `maxLength`. In
  different steps they may be together. The W3C suite needs both: `IDREFS_length006` and `errF001`.
- An order that is not certain is no error: `P1M` and `P30D`, or two times of which only one has a timezone.
- An enumeration value must fit the patterns and other facets of the base, but not the other facets of its own step.
- `xs:QName` values are compared without their prefix, so a wrong prefix in a restricted enumeration is not found.
- `compareValues` can also order dates in a document, but the validator does not use it: range facets on dates and durations
  are still not applied to documents.
- `valueLength.ts` moved to `src/lib/xsd/utils/`, and the table of built-in base types to `builtinBase.ts`, for the layer rule.
- Not done: `base64Binary_enumeration003` (unused bits in the last character) and `anyURI_a003`, `anyURI_b004` and `anyURI_b006`
  need stricter lexical rules for built-in types, which would reject documents too. The `xs:NOTATION` rules are for CK-049.

Release as `feat!:`. Rejected now, and accepted before: a facet that the base type does not have (such as `fractionDigits` on an
`xs:string`, `maxLength` on an `xs:int`, or `enumeration` on an `xs:boolean`), a range or enumeration value that is not one of the base
type, a facet that is given twice, facets that contradict each other, a facet wider than that of the base (also of a built-in type, such as
`fractionDigits="1"` on an `xs:integer`), and a change to a facet with `fixed="true"`.
