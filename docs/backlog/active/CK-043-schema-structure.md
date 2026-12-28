---
id: CK-043
title: Reject a schema with a wrong structure
area: xsd
priority: P1
status: todo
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
