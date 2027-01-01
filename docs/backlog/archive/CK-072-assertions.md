---
id: CK-072
title: Support xs:assert and xs:assertion
area: validator
priority: P1
status: done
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

XSD 1.1 mode checks `xs:assert` and `xs:assertion`. `Assertions` (`src/lib/xsd/checks/assertions.ts`) compiles them with the schema, `faultsOf` checks the facet, and
`DocumentValidator` checks those of a complex type on an `AssertedElement` (`src/lib/validator/assertedNodes.ts`), which reads the DOM and `Assessments` when asked.

- W3C: 285 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 1,011 to 726 tests. XSD 1.0 has the same results. `Assert.testSet` and `assertion.testSet` have no
  failures left. `assert.testSet` has three, all of `assert_029`: they need `targetNamespace` on a local attribute (CK-064).
- The JavaScript in `dist` grows by 4.8%, from 277,058 to 290,326 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change. In 1.1 mode 10,000 elements with `@min le @max` take 0.21 s and 40,000 take 1.0 s; without the assertion that is
  0.14 s and 0.59 s.

For the release notes: `ValidationErrorCode` has the new value `ASSERTION_FAILED`. An exhaustive `switch` over the codes in TypeScript gets a compile error.

**One test failed because of this change: `complex002` of `Complex.testSet`.** It passed before only because its schema has an `xs:assert`. It needs the rule that `mixed` on a type
and on its `xs:complexContent` may not differ. That rule is listed in CK-064, but it is done here (`hasMixedConflict` in `derivation.ts`), because the alternative was a larger
baseline. CK-064 does not have to do it again.

What would surprise you:

- `xpathDefaultNamespace` is now allowed on `xs:schema`. Identity constraints do not read it until CK-065, so a schema with both is `SCHEMA_INVALID` instead of silently wrong.
  `Definitions.xpathNamespaceOf` finds the namespace for any node; CK-065 and CK-073 can use it.
- `current-date()` is read for each evaluation, not once for a whole `validate()` as CK-071 had in mind. `faultsOf` is called from many places without a context, and XPath only asks
  for one moment within an expression. The implicit time zone is UTC.
- For the same reason the prefix of an `xs:QName` in `$value` of an `xs:assertion` is looked up in the schema. An enumeration compares such names as text, which comes to the same.
  An `xs:assert` uses the prefixes of the document.
- An element with other mistakes is still checked, so `max="x"` with `@min le @max` gives two errors.
- An attribute such as `xsi:type` is visible, without a type. A list has the type `xs:anySimpleType` for `instance of element(*, ...)`, also an `xs:NMTOKENS`.
- The example of something that 1.1 mode does not support, in `xsdVersion.test.ts`, was `xs:assert` and is now `xs:openContent`.
