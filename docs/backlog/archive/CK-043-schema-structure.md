---
id: CK-043
title: Reject a schema with a wrong structure
area: xsd
priority: P1
status: done
depends_on: [CK-042]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/utils/documentExtractor.ts]
optional_context: []
estimate: L
touches_harness: true
---

## Context

A misspelled attribute such as `minOccur` is ignored, and `maxOccurs="many"` accepts any number of elements. Decision: ADR-034.

## Must Follow

- The normative source is the schema for schemas, Structures 1.0, appendix A, plus the rules in the "XML Representation" sections.
- Attributes from another namespace are allowed on every XSD element.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- One table with, per XSD element, its attributes, their values, and its children with their order and number.
- Errors for combinations that are not allowed, such as `ref` with `name`, or `default` with `fixed`.
- An error for an `id` that is not a name or is used twice.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `minOccur="0"`, `maxOccurs="many"` and two `xs:annotation` in one element each give `SCHEMA_INVALID`.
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

The table is `src/lib/xsd/checks/shapes.ts`, and `checkStructure` in `src/lib/xsd/checks/structure.ts` compares the schema with
it, before `checkNames`. Tests: `src/lib/core/schemaStructure.test.ts`.

- W3C: 1,490 tests fixed and none newly failing; 33,990 to 35,480 of 38,098 pass.
- JavaScript in `dist`: 478,927 to 507,471 bytes (+28.5 kB), measured after `npm run clean`.
- Benchmark: a single cold run takes about 8.7 ms instead of 7.6 ms. Repeated calls take about 0.248 ms instead of 0.207 ms.

What would surprise you:

- The W3C suite calls some schemas with XSD 1.1 parts valid for 1.0, so two things go beyond the schema for schemas of 1.0.
  `removeExcludedNodes` leaves out elements that a condition such as `vc:minVersion="1.1"` excludes, for the parser too.
  `notNamespace` and `notQName` on a wildcard are accepted, but still not applied.
- `builtinTypeCheck.ts`, `xsdPattern.ts` and `unicodeBlocks.ts` moved from the validator to `src/lib/xsd/utils/`, because a check on
  the schema may not import the validator. The paths in CK-044 and CK-045 are updated.
- The lexical value of the length and digit facets and of `whiteSpace` is checked here. How facets fit the base type and each
  other is for CK-045.
- Tests in this repository that had an invalid schema were corrected; three that expected a missing, empty or prefixed element
  name to be tolerated were removed. That fixed a listed duplication, so the maintainability baseline shrank by one.
- Not done: two attributes with one name in a type, and an attribute group that refers to itself. They are rules on components.

Release as `feat!:`. Rejected now, and accepted before: unknown or misplaced elements and attributes (such as `minOccurs` on a global
element, or `xs:any` or `xs:attribute` in the wrong place), values that are not allowed, `minOccurs` above `maxOccurs` (also
`maxOccurs="0"` without a `minOccurs`), forbidden combinations, an `id` that is no name or is used twice, and text between elements.
