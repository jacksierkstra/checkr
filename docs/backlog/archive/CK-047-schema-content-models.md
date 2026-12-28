---
id: CK-047
title: Reject a schema with an ambiguous content model
area: xsd
priority: P2
status: done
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

`checkContentModels` in `src/lib/xsd/checks/` runs after `checkAttributes`, when that found nothing. It checks each type and each named
group. CK-048 can use `contentModelOf` (`particles.ts`): the particles of a type in document order, with groups expanded and what an
extension inherits. `Substitutions` gives the elements that a declaration accepts, `Ambiguities` does Unique Particle Attribution.
Tests: `src/lib/core/schemaContentModels.test.ts`.

- W3C: 63 tests fixed and none newly failing; 36,711 to 36,774 of 38,098 pass.
- JavaScript in `dist`: 621,488 to 651,687 bytes (+30.2 kB), measured after `npm run clean`.
- Benchmark: a cold run takes about 9.6 ms instead of 9.2 ms, repeated calls about 0.282 ms instead of 0.266 ms. A schema with 80 complex
  types of 10 elements takes 9.8 ms per call instead of 8.3 ms.
- `maxOccurs="100000"` costs nothing extra: the check does not count rounds, it only looks at whether their number is fixed.

What would surprise you:

- One kind of ambiguity is missed: a group that repeats a fixed number of times, with rounds of varying length, such as
  `((a{1,2} | b){2}, b)`. Finding it needs arithmetic on the occurrences. A comparison with an exact check on about 80,000 random
  models (not kept) found no valid model that is rejected, and 10 ambiguous ones that are accepted, all of this kind.
- An `xs:any` with `notQName` or `notNamespace` is not compared. checkr does not apply these attributes of XSD 1.1, and W3C `s3_10_1ii08`
  and `s3_10_1ii09` call an element next to one valid.
- An extension of `xs:anyType` that adds elements is rejected: the `xs:any` that it inherits also matches them.
- Two elements with one name and each their own type without a name are rejected, also when those types are the same text.
- A group that needs an `xs:import` stands for something unknown between its neighbours, so `(a?, group, a)` is accepted.
- Three existing tests used an ambiguous schema. The schemas were corrected; what they check is the same.
- Not done: an invalid restriction of a content model, which is for CK-048. Every W3C schema in the particles set that is still wrongly
  accepted has a restriction in it.

Release as `feat!:`. Rejected now, and accepted before: a content model in which an element can match two particles, such as `(a?, a)` or
an `xs:any` next to an element that it accepts; elements with one name and different types in one content model; and an `xs:all` in
another group, repeated, or combined with elements of a base type.
