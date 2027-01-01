---
id: CK-069
title: Compare a restriction with its base by the rule of XSD 1.1
area: xsd
priority: P3
status: done
depends_on: [CK-068]
required_context: [docs/research/xsd-11.md, docs/adr/ADR-034-schema-validation.md, docs/type-system.md]
optional_context: []
touches_harness: true
estimate: L
---

## Context

XSD 1.0 compares a restriction with its base by a table of particles, which rejects restrictions that do no harm. XSD 1.1 only asks that the restriction accepts nothing that its base does not
(Structures 1.1, 3.4.6.3 and 3.4.6.4). W3C tests that 1.0 mode rejects and 1.1 accepts: `addB118`, `groupH021v`, `particlesHb008`, `particlesHb011`, `particlesT002`, `particlesT009`, `particlesZ023`,
`particlesZ024` and `particlesZ028`. `restrictionOfComplexTypes.testSet` has more.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The time to check a schema stays bounded. A comparison that grows too large stops at a limit.
- What stops at the limit is not silently accepted. The specification lets a processor find such a mistake in the document: an element must then also fit the base type. Or it is reported; the outcome says which.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.
- Do not remove the table of 1.0: that mode keeps it.

## Deliver

- A comparison of two content models by what they accept, walking both at once, in 1.1 mode. `matchContent` tracks positions in a comparable way.
- The other conditions of 3.4.6.4 for a child: its type, `nillable`, `fixed`, `block`, identity constraints and `processContents`.
- `xs:all`, wildcards and open content in that comparison.
- `particlesZ031`: an `xs:complexContent` that extends a type with simple content is an error in 1.1.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- The tests above pass for 1.1.
- `elemZ026` and `particlesV020`, which checkr accepts on purpose in 1.0 mode (ADR-034), get a reasoned verdict for 1.1 in the outcome.
- The "schema only" workloads of the benchmark have no clear change in 1.0 mode.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- A new rule for 1.0 mode.

## Risks

- The number of states of an `xs:all` doubles with each element. Compare two of them by counts for each name instead.
- Many schemas are fine with a small extension of the table of 1.0. If a trial shows that this passes the same tests, propose it to the owner first: it is less code.

## Dependencies

CK-068. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

In XSD 1.1 mode `ContentComparison` walks through a restriction and its base at once and compares what they accept, with `xs:all`, wildcards, open content and how each child is validated. The states of that walk
(`contentState.ts`) are the ones that the validator now uses for 1.1 content and for each `xs:all`; they replace `matchPath` and `matchAll`. 1.0 mode keeps its table. `docs/type-system.md` says how it works.

- W3C: 20 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 142 to 122 tests. All tests in the Context pass, with `particlesZ031`, eight `xs:all` tests, `wild049` and `wild050`. XSD 1.0 has the same results.
- The JavaScript in `dist` grows by 6.2%, from 336,087 to 356,979 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change in any workload, the "schema only" ones included.
- `elemZ026` and `particlesV020` are valid in 1.1 as well. In both the restriction refers to one member of the substitution group that the base refers to. The base validates that element with the very same
  declaration, so it accepts all that the restriction does. The suite expects them to be invalid, so they stay in `unreachable.json` for both versions.
- **At the limit** the mistake is reported, not looked for in the document: `SCHEMA_INVALID`, with a message that the content is too large to compare. Without wildcards the table of 1.0 decides first, which accepts
  only what fits. Checking the document instead would mean validating each element against two types. The limit is a fixed amount of work, at most about a second.

What would surprise you:

- A local element may restrict a strict `xs:any` for which no global element exists. By the letter of 3.4.6.4 it may not, but dozens of W3C tests expect it to be valid.
- A restriction is also rejected when it leaves out an optional element that an `xs:any` or open content of its own then accepts. `notQName` keeps the element out.
- What reaches the limit: a group with wildcards that repeats up to thousands of times, a sequence of more than about a hundred elements that restricts an `xs:all`, and large `xs:all` groups with open content at the
  end. Large values of `maxOccurs` on an element or `xs:any` do not.
- The smaller extension of the table, under Risks, was not tried. The table gives each part of the restriction one part of the base, and `all216`, `all234`, `wild049` and `wild050` need sums over several parts.
- A throwaway test compared some 20,000 random pairs of models with a search for a document that only the restriction accepts. It found none for a restriction that was accepted.
