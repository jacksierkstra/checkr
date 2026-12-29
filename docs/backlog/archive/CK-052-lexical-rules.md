---
id: CK-052
title: Apply the remaining lexical rules of built-in types and patterns
area: validator
priority: P2
status: done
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

The rules are in `src/lib/xsd/utils/builtinTypeCheck.ts` and `xsdPattern.ts`; that for characters is in `src/lib/xml/parser.ts`.

- W3C: 7 tests fixed and none newly failing; 38,044 to 38,051 of 38,098 pass. The other 4 of this brief were fixed by CK-051, as was
  the comparison of an enumeration by value.
- JavaScript in `dist`: 430,728 to 434,286 bytes (+3.6 kB), measured after `npm run clean`.
- Benchmark: no measurable change for a cold run.

What would surprise you:

- An `xs:anyURI` with a backslash or a space is still accepted: XSD 1.0 counts them as escaped. `anyURI_b006` is rejected for its `//`,
  which names no host.
- A year with more than four digits may not start with a zero: `02026` is rejected as well.
- Characters are checked in Node.js only. A browser already rejects them. A document that declares XML 1.1 may hold references to
  more characters.

Release as `feat!:`. Rejected now, and accepted before: a value with a `_` where a pattern has `\w`; an `xs:anyURI` such as `:a`, `a:`, `100%` or
`//`; the year 0000; an `xs:QName` with the prefix `xmlns`; an `xs:base64Binary` such as `ab==`; and a document or schema with a character that XML 1.0
does not allow, such as `&#1;`.
