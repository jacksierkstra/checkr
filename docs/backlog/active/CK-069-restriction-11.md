---
id: CK-069
title: Compare a restriction with its base by the rule of XSD 1.1
area: xsd
priority: P3
status: todo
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
