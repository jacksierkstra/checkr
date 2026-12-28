---
id: CK-046
title: Reject a schema with an invalid derivation or default value
area: xsd
priority: P2
status: todo
depends_on: [CK-042, CK-045]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/resolvers/modules/TypeExtender.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.ts]
optional_context: []
estimate: L
touches_harness: true
---

## Context

The rules for deriving a type are not checked, nor is a `default` or `fixed` value against its type. Decision: ADR-034.

## Must Follow

- Structures 1.0: 3.4.6 and 3.14.6 for types, 3.3.6 for elements and substitution groups, 3.2.6 for attributes.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for a derivation that `final` forbids, a base of the wrong kind, a list of lists, a type that derives from itself,
  and a circular substitution group.
- Errors for attributes and an `xs:anyAttribute` that a restriction may not have.
- Errors for a `default` or `fixed` that its type does not accept, and for one on an `xs:ID`.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `<xs:element type="xs:int" default="abc"/>` gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.

## Dependencies

CK-042, CK-045. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
