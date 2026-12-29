---
id: CK-052
title: Apply the remaining lexical rules of built-in types and patterns
area: validator
priority: P2
status: todo
depends_on: [CK-050, CK-051]
required_context: [docs/type-system.md]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Some values are accepted that XSD 1.0 does not allow, and equal dates with another spelling do not match an enumeration.

Fixes 11 W3C tests that fail today: `QName009_2092/QName009_2092.v`, `anyURI_a003_1338/anyURI_a003_1338`, `anyURI_b004_1354/anyURI_b004_1354`,
`anyURI_b006_1356/anyURI_b006_1356`, `base64Binary_enumeration003_1321/base64Binary_enumeration003_1321`,
`dateTime011_2008/dateTime011_2008.i`, `dateTime_enumeration005a_1129/dateTime_enumeration005a_1129.v`,
`dateTime_enumeration005b_1130/dateTime_enumeration005b_1130.v`, `reZ002/reZ002.i`, `xv009/xv009.n01.xml`,
`xv009/xv009.n03.xml`.

## Must Follow

- The owner decided on 2026-12-29 that `\w` no longer matches `_` and that `xs:anyURI` becomes stricter, although documents that pass today will fail.

## Do Not

- Do not add a test to the W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- Rejected: the year 0000, the prefix `xmlns`, bits in the padding of an `xs:base64Binary`, characters that XML 1.0 does not allow, and values such as `:a` for an `xs:anyURI`.
- An enumeration compared by value.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `first_last` does not match `\w+`.
- `2002-01-01T12:01:01Z` fits an enumeration of `2002-01-01T12:01:01-00:00`.
- The W3C tests above pass, and no W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Schemas in several documents (ADR-009).

## Risks

- Breaking: documents or schemas that pass today can be rejected. Say which in the outcome, and release with a `!`.

## Dependencies

CK-050, CK-051. Shrinks the W3C baseline (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
