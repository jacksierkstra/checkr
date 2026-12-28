---
id: CK-044
title: Reject a schema with an invalid pattern
area: xsd
priority: P2
status: todo
depends_on: [CK-042]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/validator/utils/xsdPattern.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

A pattern that cannot be run rejects every value with `PATTERN_MISMATCH`. A pattern that JavaScript runs but XSD does not
allow is accepted. Decision: ADR-034.

## Must Follow

- The grammar is Datatypes 1.0, appendix F.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- `SCHEMA_INVALID` for both kinds.
- The code that reports an unusable pattern per value removed, and its entry under "Known Limitations".
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- The pattern `[a` gives one `SCHEMA_INVALID`, and no `PATTERN_MISMATCH`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- Checkr accepts some escapes that XSD leaves undefined on purpose, because schemas rely on them. If a W3C test needs one
  rejected, stop and report.

## Dependencies

CK-042. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
