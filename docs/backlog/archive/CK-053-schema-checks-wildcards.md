---
id: CK-053
title: Add the last schema checks, and notQName and notNamespace
area: validator
priority: P3
status: done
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

- W3C: 7 tests fixed and none newly failing; 38,051 to 38,058 of 38,098 pass. `s3_10_6v01i` and `s3_10_6v04i` were fixed by CK-051, which
  needed `notQName` and `notNamespace` already.
- JavaScript in `dist`: 434,285 to 440,524 bytes, measured after `npm run clean`.
- Benchmark: no measurable change for a cold run (8.8 to 9.1 ms, against 8.6 to 9.1 ms).

`checkExclusions` (`src/lib/xsd/checks/exclusions.ts`) is new; the other checks are in `structure.ts`, `attributeUses.ts` and `substitutions.ts`.

What would surprise you:

- An element with `block="substitution"` no longer passes the members of its own group on to the head of the group that it is in. That
  is what `elemZ027_c` asks for. The letter of Structures 1.0, 3.3.6 only looks at the `block` of the head. It holds for documents too: such
  a member gets `DERIVATION_BLOCKED`.
- A `notQName` for a name that the wildcard does not allow anyway is an error in the schema. XSD 1.1 says so.
- The comparison of a restriction with its base ignores `notQName` and `notNamespace`.

Release as `feat!:`. Rejected now, and accepted before: schemas with an empty `xml:lang`, an `xs:union` that holds only an annotation, an
`xs:anyAttribute` that cannot be combined with that of its base, or a wrong `notQName` or `notNamespace`; and documents with a member of a group
that a head in between blocks.
