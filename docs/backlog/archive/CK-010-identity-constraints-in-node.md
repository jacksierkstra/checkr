---
id: CK-010
title: Make identity constraints work in Node.js
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
touches_harness: true
---

## Context

`Checkr.validate` throws `XPathResult is not defined` in plain Node.js for every schema with an `xs:key`,
`xs:unique` or `xs:keyref` that gets evaluated. `evaluateXPathNodes` calls `doc.evaluate`, which browsers and jsdom provide but
`@xmldom/xmldom` does not. The unit tests run in jsdom (ADR-008), so they pass. 262 W3C tests crash on it.

ADR-029 (proposed) says `document.evaluate` is native in Node.js 18+. It is not; its author should correct that.

## Must Follow

- XSD 1.0 allows only a small XPath subset in `xs:selector` and `xs:field` (Structures, 3.11.6): child steps, a
  leading `.//`, `|`, `*`, prefixes, and `@attribute` as the last step of a field.
- Node.js and browsers use the same implementation.

## Do Not

- Do not add an XPath dependency.
- Do not make jsdom a runtime requirement.

## Deliver

- An evaluator for that subset, replacing `doc.evaluate`.
- Unit tests for it, including one that validates with `globalThis.DOMParser` absent.

## Acceptance Criteria

- No W3C test crashes with `XPathResult is not defined`.
- The existing identity constraint tests still pass.

## Out of Scope

- General XPath, as `xs:assert` or Schematron would need (ADR-029).

## Risks

- Tests that crash today may turn into wrong verdicts; those stay in the baseline.

## Dependencies

None. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`selectNodes` in `src/lib/validator/utils/identityPath.ts` evaluates the XSD subset of XPath with plain DOM calls, for
Node.js and browsers alike. `doc.evaluate` is gone.

- **Prefixes** resolve against the schema, as XSD requires: the parse step stores them in
  `XSDIdentityConstraint.namespaces`. `doc.evaluate` got no resolver, so a prefixed path could not work in browsers
  either. One map serves the selector and all fields, so a field that redeclares a prefix is not supported.
- **Without a prefix** a name means "no namespace", even when the schema has a default namespace (XPath 1.0).
- **Unsupported expressions** and undeclared prefixes select nothing. Rejecting the schema is CK-013.
- **The result is a set**, not always in document order. Identity constraints do not need the order.

W3C: no `XPathResult` crash is left, and the baseline shrank from 9131 to 8924 tests.

**Left as it was: the constraint rules around the evaluator.** They have bugs that the crash used to hide in Node.js, so
some correct documents are rejected. No brief yet:

- An `xs:keyref` with several fields compares each field with the whole key, so it never matches.
- An `xs:key` whose selector matches nothing is reported; XSD allows it (`idG021`).
- An `xs:key` or `xs:unique` with only some fields present still counts; a key should then fail.
- A keyref only sees keys declared on the same element, not those on descendants.
- Values are compared as text, not by their type.

ADR-029 still says that Node.js 18+ has `document.evaluate`. It does not; that is for its author to correct.

For the `fix:` release note: in Node.js, documents under a schema with identity constraints are now validated instead of
throwing.
