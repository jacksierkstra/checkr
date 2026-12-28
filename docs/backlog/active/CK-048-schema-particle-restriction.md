---
id: CK-048
title: Reject a schema with an invalid restriction of a content model
area: xsd
priority: P3
status: todo
depends_on: [CK-047]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/resolvers/modules/TypeRestrictor.ts]
optional_context: []
estimate: L
touches_harness: true
---

## Context

An `xs:complexContent` restriction may allow content that its base does not. The W3C particle tests are the largest group that
no earlier step covers. Decision: ADR-034.

## Must Follow

- Structures 1.0, 3.9.6: Particle Valid (Restriction), with its table of cases and the rules for pointless groups.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for a restriction that is not valid, for every case in the table.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- A restriction that makes a required element optional gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- The table is known to reject some restrictions that are correct in practice. Follow the W3C tests.

## Dependencies

CK-047. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
