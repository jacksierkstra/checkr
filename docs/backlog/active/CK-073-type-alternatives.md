---
id: CK-073
title: Support xs:alternative and inheritable attributes
area: validator
priority: P2
status: todo
depends_on: [CK-071]
required_context: [docs/research/xsd-11.md, docs/adr/ADR-029-xpath-evaluation.md, docs/type-system.md]
optional_context: [docs/adding-an-xsd-feature.md]
touches_harness: true
estimate: M
---

## Context

`xs:alternative` chooses the type of an element by its attributes: `<xs:alternative test="@kind='book'" type="BookType"/>`. 130 W3C tests fail on it (Structures 1.1, 3.12 and 3.3.5.6).

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- `actualType` in `src/lib/validator/xsiType.ts` stays the only place that decides the type of an element. An `xsi:type` must derive from the chosen type.
- The expression sees the element with its attributes, all untyped, and nothing else.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `xs:alternative` in `xs:element`. The first that holds decides; the last may have no `test`, and is the default. An error in an expression means that it does not hold.
- `xs:error` as the type: the element is then invalid, whatever it holds.
- `inheritable` on `xs:attribute`: an element sees the inheritable attributes of its ancestors in these expressions, unless it has its own.
- The checks of the schema: each type derives from the declared one or is `xs:error`, two elements with one name have the same alternatives, and a restriction of an element with alternatives (3.4.6.4).
- `xpathDefaultNamespace` on `xs:alternative`.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `CTA.testSet`, `typeAlternatives.testSet` and `typeAlternativesMixed.testSet` pass for 1.1, except for tests that need another brief.
- Three elements with one name and another `kind` are each validated by their own type.
- An `xs:keyref` or an `xs:ID` in a chosen type works, because `Assessments` records that type.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Expressions that look at children or parents: the specification does not allow them to find anything.

## Risks

- Some tests expect the small subset that a processor must support, and others full XPath: `full-xpath-in-CTA` and `restricted-xpath-in-CTA` in the `version` of an `expected`. checkr supports more than the subset, so CK-060's runner must take the first.

## Dependencies

CK-071. It can be done before or after CK-072. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
