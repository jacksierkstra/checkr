---
id: CK-010
title: Make identity constraints work in Node.js
area: validator
priority: P1
status: todo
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
