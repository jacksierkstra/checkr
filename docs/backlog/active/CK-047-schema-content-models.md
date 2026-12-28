---
id: CK-047
title: Reject a schema with an ambiguous content model
area: xsd
priority: P2
status: todo
depends_on: [CK-042, CK-043]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/xsd/utils/modelGroup.ts, docs/adr/ADR-025-xs-all-full-semantics.md]
optional_context: []
estimate: L
touches_harness: true
---

## Context

A content model in which an element can match two particles is accepted, as are two elements with one name and different
types. These rules need the particles in document order, which `XSDSchema` does not keep. Decision: ADR-034.

## Must Follow

- Structures 1.0, 3.8.6: Unique Particle Attribution, Element Declarations Consistent and All Group Limited.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- A model of the particles of a type, with groups expanded, that CK-048 can use.
- Errors for the three rules.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `(a?, a)` gives `SCHEMA_INVALID`, and `(a, a)` does not.
- A schema with `maxOccurs="100000"` is checked without a noticeable delay.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- XSD 1.1 lets a declared element win from an `xs:any` next to it; XSD 1.0 calls that ambiguous. Follow 1.0.

## Dependencies

CK-042, CK-043. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
