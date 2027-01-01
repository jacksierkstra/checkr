---
id: CK-067
title: Support xs:all as in XSD 1.1
area: validator
priority: P1
status: done
depends_on: [CK-066]
required_context: [docs/research/xsd-11.md, docs/type-system.md, docs/adding-an-xsd-feature.md]
optional_context: [docs/adr/ADR-025-xs-all-full-semantics.md]
touches_harness: true
estimate: M
---

## Context

In XSD 1.1 an `xs:all` can have elements that repeat, wildcards, and references to groups, and a type can extend it. 129 W3C tests fail on it. This is the part of 1.1 that helps schema
authors most without XPath: elements in any order, some of them repeated.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The content of one `xs:all` is matched in one pass over the children. No backtracking.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `maxOccurs` above 1 on an element in an `xs:all`. The elements need not be next to each other.
- `xs:any` in an `xs:all`. A declared element wins, as in CK-066.
- `xs:group` in an `xs:all`, once, and only to a group that is an `xs:all` itself.
- An extension of a type with an `xs:all` by an `xs:all`: together they are one, with the elements in any order. Both must have the same `minOccurs`.
- `misplacedAll` and the shapes of `all`, `all/element` and `group/all` by the rules of 1.1 (3.8.6.2).
- The errors of `contentErrors` for counts in an `xs:all` above 1.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.
- ADR-025 has `maxOccurs` above 1 out of scope: add a line that this brief covers it.

## Acceptance Criteria

- `All.testSet` and `allGroup.testSet` pass for 1.1, except for tests that need another brief.
- A document with 10,000 children in an `xs:all` of 50 elements validates in a time that grows with the number of children, not its square. The outcome has the measurement.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Restriction of an `xs:all` by the rule of 1.1: CK-069. Until then the table of 1.0 applies, extended where a test needs it.
- Open content: CK-068.

## Risks

- `allEnds` in `src/lib/validator/contentMatch.ts` takes each part once. With counts and wildcards the choice matters: two wildcards may not compete, so a declaration first and then the one wildcard that fits is enough.

## Dependencies

CK-066. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

XSD 1.1 mode has all that Deliver lists. `particleOf` and `contentModelOf` make one flat `xs:all` of groups and extensions, and `allEnds` in `contentMatch.ts` counts
each particle: first the elements, then the wildcards. It does not use `matchPath`.

- W3C: 118 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 459 to 341 tests. XSD 1.0 has the same results.
- `allGroup.testSet` passes. In `All.testSet` 8 tests fail: `all216`, `all221`, `all225`, `all226`, `all231`, `all232`, `all234` and `all237`. All are valid restrictions that the table of 1.0
  rejects, so they need CK-069, as do `wild049` and `wild050`.
- 10,000 children in an `xs:all` of 50 elements take 33 ms, 20,000 take 73 ms, 40,000 take 134 ms and 80,000 take 264 ms. With mistakes it is 2 to 12 times as much, and grows in the same way.
- The JavaScript in `dist` grows by 1.5%, from 316,601 to 321,492 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change.

What would surprise you:

- An `xs:all` cannot extend mixed content without child elements in 1.1 (`all308`): that is an empty `xs:sequence`. 1.0 mode still accepts it.
- The table of restrictions has three additions for 1.1, which CK-069 can drop: any order in an `xs:all`, a single `xs:any` as a restriction of one, and `takes`. That last one rejects `wild069`, where an
  `xs:any` in the restriction accepts an element that the base declares and the restriction leaves out. Without it that test would have become a new failure.
- Left as it is, because 1.0 mode may not change: an optional `xs:sequence` of an unbounded `a` and a `b` reports `OCCURRENCE_VIOLATION` for a single `a`, where `b` is missing (`roundsOf` in
  `contentErrors.ts`). An `xs:all` reports it right.
