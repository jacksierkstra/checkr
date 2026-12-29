---
id: CK-053
title: Add the last schema checks, and notQName and notNamespace
area: validator
priority: P3
status: todo
depends_on: [CK-051]
required_context: [docs/type-system.md]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Four mistakes in a schema are not found, and `notQName` and `notNamespace` of XSD 1.1 are accepted but not applied. The W3C suite tests them for XSD 1.0 too.

Fixes 9 W3C tests that fail today: `annotF001/annotF001`, `annotF003/annotF003`, `elemZ027_c/elemZ027_c`, `stE012/stE012`, `wildZ013/wildZ013`,
`s3_10_6ii01/s3_10_6v01i`, `s3_10_6ii04/s3_10_6v04i`, `s3_10_6si02/s3_10_6si02s`, `s3_10_1si02/s3_10_1si02s`.

## Must Follow

- The owner decided on 2026-12-29 to apply `notQName` and `notNamespace`. That is no step towards the rest of XSD 1.1.

## Do Not

- Do not add a test to the W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- Errors for an empty `xml:lang`, an `xs:union` with only an annotation, an `xs:anyAttribute` union that XSD 1.0 cannot express, and a restriction to a member that the `block` of a head excludes.
- `notQName` and `notNamespace` applied to elements and attributes.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- An `xs:anyAttribute` with `notNamespace="##local"` rejects an attribute without a namespace.
- The W3C tests above pass, and no W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Schemas in several documents (ADR-009).

## Risks

- Breaking: documents or schemas that pass today can be rejected. Say which in the outcome, and release with a `!`.

## Dependencies

CK-051. Shrinks the W3C baseline (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
