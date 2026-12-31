---
id: CK-068
title: Support open content
area: validator
priority: P2
status: todo
depends_on: [CK-067]
required_context: [docs/research/xsd-11.md, docs/type-system.md, docs/adding-an-xsd-feature.md]
optional_context: []
touches_harness: true
estimate: M
---

## Context

`xs:openContent` lets a type accept elements that it does not declare, between the others (`interleave`) or after them (`suffix`). `xs:defaultOpenContent` does it for a whole schema. 150 W3C tests
fail on them (Structures 1.1, 3.4.2.3 and 3.4.4.3).

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- Open content is a property of the content model that `Schema` gives. It is not written into the particles as extra wildcards.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `xs:openContent` in `xs:complexType`, `xs:restriction` and `xs:extension`, with `mode` `none`, `interleave` or `suffix`.
- `xs:defaultOpenContent` with `appliesToEmpty`, and its place in `xs:schema`.
- In a document: a child that no particle takes goes to the wildcard, with its `processContents`. A declared element wins.
- Extension by the rules of 3.4.6.2: what the base accepts, the extension accepts too.
- `##definedSibling`, and the rule on types with one name of CK-066, count open content.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `Open.testSet` and `openContent.testSet` pass for 1.1, except for tests that need another brief.
- In `suffix` mode an extra element before a declared one is an error, with a code that says which element is wrong.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Restriction between types with open content beyond what 3.4.6.4 needs for the tests: CK-069.

## Risks

- With `interleave`, a declared element that is too many can count as an extra one. The specification decides whether it does; the tests in `Open.testSet` show it.
- An empty content that becomes open is no longer empty, which `contentOf` decides for many checks.

## Dependencies

CK-067, and CK-066 through it. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
