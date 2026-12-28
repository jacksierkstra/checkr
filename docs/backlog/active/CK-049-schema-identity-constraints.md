---
id: CK-049
title: Reject a schema with an invalid identity constraint or notation
area: xsd
priority: P3
status: todo
depends_on: [CK-042, CK-043]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/validator/utils/identityPath.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

The `xpath` of a selector or field is not checked against the subset that XSD allows, nor is a `keyref` against its key. Decision: ADR-034.

## Must Follow

- Structures 1.0, 3.11.6 and 3.12.6.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for an `xpath` outside the subset, a `keyref` with another number of fields than its key, and an `xs:NOTATION` used
  without an enumeration.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- A selector with `xpath="a[1]"` gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.

## Dependencies

CK-042, CK-043. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
