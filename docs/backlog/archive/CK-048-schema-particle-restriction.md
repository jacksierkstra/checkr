---
id: CK-048
title: Reject a schema with an invalid restriction of a content model
area: xsd
priority: P3
status: done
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

`checkRestrictions` in `src/lib/xsd/checks/restrictions.ts` runs after `checkContentModels`, when that found nothing. It compares the
content of each restriction with that of its base, by the table of 3.9.6. `keepsFixedValue` moved to `fixedValues.ts`, because
`checkAttributes` uses it too. Tests: `src/lib/core/schemaContentModels.test.ts`.

- W3C: 218 tests fixed and none newly failing; 36,774 to 36,992 of 38,098 pass.
- JavaScript in `dist`: 651,687 to 677,609 bytes (+25.9 kB), measured after `npm run clean`.
- Benchmark: a cold run takes about 9.4 ms, against 9.6 ms noted for CK-047. Repeated calls on a small schema stay at 0.030 ms. A
  schema with 80 complex types of 10 elements takes 8.8 ms instead of 8.3 ms, and 11.0 ms instead of 9.4 ms when half of them
  are restrictions.

What would surprise you:

- The W3C tests contradict each other on an element that restricts a group. The owner chose the looser reading, which ADR-034
  records: `a?` may restrict `(a | b)?`. So `particlesHa161`, `particlesK006`, `particlesV020` and `elemZ026` stay in the
  baseline. The letter of the rule would fix those four and reject `particlesZ001`, which the suite calls valid.
- The rest follows the letter, which also rejects some restrictions that are correct in practice, such as a choice `(a | b)` for
  `(a?, b?)`.
- `checkRestrictions` relies on content that is not ambiguous: it takes the first particle of the base that fits.
- Three existing test files restricted a base that did not allow the content. The schemas were corrected; what they check is the same.
- Not done: `elemZ027_c`, an invalid schema that is still accepted. Its status at W3C is "queried".

Release as `feat!:`. Rejected now, and accepted before: a restriction whose content its base does not allow, such as a required element
that becomes optional, a higher `maxOccurs`, a new element or another order, a type that does not restrict that of the base, or a wider
`xs:any`.
