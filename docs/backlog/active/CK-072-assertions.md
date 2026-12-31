---
id: CK-072
title: Support xs:assert and xs:assertion
area: validator
priority: P1
status: todo
depends_on: [CK-071]
required_context: [docs/research/xsd-11.md, docs/adr/ADR-029-xpath-evaluation.md, docs/type-system.md]
optional_context: [docs/adding-an-xsd-feature.md]
touches_harness: true
estimate: M
---

## Context

The feature that most users mean by XSD 1.1: a rule between values, such as `@min le @max`. 293 W3C tests fail on it, the largest group (Structures 1.1, 3.13 and Datatypes 1.1, 4.3.13).

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- An assertion on a type is checked after the children and attributes of the element, from the records of the walk.
- The expression sees the element as a root: nothing outside it. The element itself is untyped, what is in it is typed.
- `xs:assertion` is a facet like the others, so `faultsOf` checks it, for documents, defaults and enumerations alike.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `xs:assert` in `xs:complexType`, `xs:restriction` and `xs:extension`. Those of the base type apply too.
- `xs:assertion` in a restriction of a simple type or of simple content, for atomic types, lists and unions.
- `$value`: typed, a sequence for a list, the member type for a union, and empty for an element that is nil, invalid or has no simple content.
- `xpathDefaultNamespace` on both.
- A new code `ASSERTION_FAILED` with `expected` the expression. It is additive (ADR-020). The message says why when the evaluation gave an error.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.
- An example in the README.

## Acceptance Criteria

- `Assert.testSet`, `assert.testSet` and `assertion.testSet` pass for 1.1, except for tests that need another brief.
- `<xs:assert test="@min le @max"/>` rejects `min="10" max="9"` for integers.
- An expression with a syntax error is `SCHEMA_INVALID`, also when no document uses the type.
- A document with 10,000 elements that each have a simple assertion does not get slower than linear.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Messages of the schema author's own, such as from `xs:appinfo`.

## Risks

- `ValidationErrorCode` grows. A caller with an exhaustive `switch` gets a compile error; say so in the release notes.
- Tests with `current-date()` depend on the day. The suite chose dates that are far away; unit tests must do the same.
- Assertions on nested types evaluate over the same descendants again. A `//` in each of many levels is quadratic.

## Dependencies

CK-071. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
