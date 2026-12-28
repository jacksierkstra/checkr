---
id: CK-045
title: Reject a schema with facets that do not fit
area: xsd
priority: P2
status: todo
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
