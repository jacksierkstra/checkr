---
id: CK-079
title: Support xs:override
area: xsd
priority: P2
status: todo
depends_on: [CK-077]
required_context: [docs/adr/ADR-036-schemas-from-the-caller.md, docs/type-system.md]
optional_context: [docs/research/xsd-11.md, docs/adr/ADR-028-xsd-11-support.md]
touches_harness: true
estimate: M
---

## Context

`xs:override` of XSD 1.1 includes a document and replaces declarations in it by others, which need not derive from the original (Structures 1.1, 4.2.5). Of the 91 W3C tests for XSD 1.1 with one main document that use it, 83 give the wrong verdict
today.

## Must Follow

- Without `resolveSchema` nothing changes: the existing tests pass unchanged, and so do the W3C tests that run today.
- It exists only in 1.1 mode. In 1.0 mode it stays an error.
- The replacement also holds in the documents that the overridden one includes or overrides itself.

## Do Not

- Do not add a test to a W3C baseline or to `scripts/conformance/unreachable.json` without the owner.
- Do not implement the XSLT of appendix F of the specification: only its result counts.

## Deliver

- `xs:override` for types, groups, attribute groups, elements, attributes and notations.
- A declaration in it that replaces nothing has no effect, and is no error.
- Chains and circles of `xs:override` and `xs:include`.
- The W3C tests that use it run. Tests through `Checkr.validate`, and the documentation up to date.

## Acceptance Criteria

- An overridden element is validated by its new declaration, also where the original document refers to it.
- `Override.testSet` passes for 1.1, except for tests that need another brief.
- The outcome has the number of W3C tests that pass and fail for this construct, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Changes to `xs:redefine`.

## Risks

- One document can be overridden in one place and included as it is in another. Then its declarations are there twice, which is an error unless they are the same.

## Dependencies

CK-077 for the documents, and CK-060 through it for the 1.1 mode. Changes the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
