---
id: CK-073
title: Support xs:alternative and inheritable attributes
area: validator
priority: P2
status: done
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

XSD 1.1 mode supports `xs:alternative`, `inheritable` and `xs:error` as a chosen type. `Alternatives` (`src/lib/xsd/checks/alternatives.ts`) gives the types of an element with
their tests, which `Assertions` compiles. `actualType` chooses one, on a `testedElement` (`src/lib/validator/assertedNodes.ts`) with only the attributes, all untyped.

- W3C: 136 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 726 to 590 tests. XSD 1.0 has the same results. `typeAlternativesMixed.testSet` has no failures left.
- `typeAlternatives.testSet` has four, all of `s3_12v09` and `s3_12ii04`: an element next to a wildcard that accepts it (CK-066).
- `CTA.testSet` has two, `cta0021.v01` and `cta0024.v01`. They need the address of the document or schema, which checkr does not get. CK-075 has to account for them.
- The JavaScript in `dist` grows by 3.4%, from 290,326 to 300,337 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change.

**The runner does not take `full-xpath-in-CTA`,** other than the risk above assumed. It skips ten schema tests of `CTA.testSet` with two expected results, as "no single expected
result". checkr accepts all ten schemas, which is right for full XPath. Running them changes the number of tests in the baseline, so that is for the owner.

**Four tests first failed because of this change, and were fixed here instead of added to the baseline.** They passed before only because their schema was rejected.

- `cta0006.n02` has an `xs:QName` with a prefix that the document does not declare. checkr accepted that. 1.1 mode now rejects it, on elements and attributes, as `TYPE_MISMATCH`
  and `ATTRIBUTE_INVALID`. 1.0 mode still accepts it. One test of CK-072 had such a document, and now declares the prefix.
- `wild078`, `wild079` and `wild081` need the same alternatives on an element and on the global one that an `xs:any` next to it accepts. That is done; the rule for
  types is still CK-066.

What would surprise you:

- `collection()` without an argument is now empty instead of an error, because `cta0022` needs it. This changes a choice of CK-071.
- Two tests are the same when they compile to the same expression, so `@k=1` and `@k = 1` are. Two types in place are never the same.
- A default alternative that names the declared type is the same as none.
- An `xs:error` that an element declares itself gives the same single error, and now also rejects an element that is nil.
- The example of an attribute that 1.1 mode does not support, in `xsdVersion.test.ts`, was `inheritable` and is now `defaultAttributesApply`.
