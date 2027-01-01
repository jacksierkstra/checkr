---
id: CK-066
title: Let an element win from a wildcard, as in XSD 1.1
area: validator
priority: P2
status: done
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md, docs/type-system.md]
optional_context: [docs/adr/ADR-034-schema-validation.md]
touches_harness: true
estimate: M
---

## Context

XSD 1.0 calls a content model ambiguous when an element matches both a declaration and an `xs:any`. XSD 1.1 allows it, and the declaration wins. 34 W3C tests fail on wildcards, and three more under
"other": `addB121`, `addB153` and `particlesFb003`. `xs:all` (CK-067) and open content (CK-068) rely on this rule.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The comparison of wildcards lives in `src/lib/xsd/utils/attributeWildcard.ts` and `src/lib/xsd/checks/exclusions.ts`, for elements and attributes alike.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- In 1.1 mode `Ambiguities` only reports two elements, or two wildcards, that compete.
- `matchContent` gives a child to the declaration when both can take it. It says now that the particle of a child is certain; that no longer follows from the schema.
- An element that a strict or lax wildcard accepts must have a type that fits a declaration with the same name in that content (3.4.4.2 and 3.8.6.3). `wild061` to `wild076` test this.
- Unions and intersections of wildcards with `notNamespace` and `notQName`, all of which 1.1 can express, and the subset test for a restriction or extension. `wild020`, `wild057` and `wild083` test this.
- A prefix in `notQName` that is not declared is an error.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `Wild.testSet`, `edcWildcard.testSet` and `wildcard.testSet` pass for 1.1, except for tests that need another brief.
- `(a?, any)` with one `a`, where only the wildcard could make the content fit: the outcome says what the specification asks for and a test fixes it.
- In 1.0 mode the same model is still `SCHEMA_INVALID`.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Wildcards in an `xs:all`: CK-067.

## Risks

- `matchContent` follows all positions at once and gives a child the first particle that fits (`??=`). With competing particles that can be one that is not on the path that ends well. Work out the rule before changing the code.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

XSD 1.1 mode has all that Deliver lists. `matchPath` (`src/lib/validator/contentPath.ts`) matches a content model with an `xs:any` in 1.1, and `matchContent` all others.
`NameConstraint` in `attributeWildcard.ts` holds what a wildcard allows, for elements and attributes alike.

- W3C: 31 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 490 to 459 tests. XSD 1.0 has the same results.
- `edcWildcard.testSet` and `wildcard.testSet` pass. What still fails in `Wild.testSet` needs an `xs:any` in an `xs:all` (CK-067), open content (CK-068, `wild074`) or identity
  constraints that leave out skipped nodes (CK-065, `wild101` to `wild104`).
- The JavaScript in `dist` grows by 3.5%, from 305,879 to 316,601 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change.

The owner decided on 2027-01-01:

- `(a?, any)` rejects one `a`. The `xs:element` takes the child, also when that leaves nothing for the `xs:any` (Structures 1.1, 3.8.4.2). This brief first said that it is accepted.
- `particlesZ033_g` expects an `xs:element` that competes with an `xs:any` to be an error. XSD 1.1 allows it, so the test is in `unreachable.json` for 1.1.

What would surprise you:

- `matchPath` drops a place that allows nothing more than another one. Without that, 500 children in `(a{1,5000}){1,5000}` took 35 seconds.
- The rule on types (3.4.4.2) is there for elements only. An attribute that an `xs:anyAttribute` accepts is not compared with a declaration in the base.
- A restriction does not apply `##definedSibling` of a wildcard in its base to a declared element. CK-069 replaces that comparison.
