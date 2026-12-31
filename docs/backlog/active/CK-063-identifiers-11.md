---
id: CK-063
title: Apply the rules for xs:ID and xs:ENTITY of XSD 1.1
area: validator
priority: P2
status: todo
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md, docs/type-system.md]
optional_context: []
touches_harness: true
estimate: M
---

## Context

115 W3C tests fail on `xs:ID` and its relatives. XSD 1.1 drops two rules that DTDs needed: one `xs:ID` attribute for each element, and no default for an `xs:ID`. In return it
extends the check of values to defaults, lists and unions (Structures 1.1, G.1.7 and 3.17.5.2).

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- `src/lib/validator/identifiers.ts` keeps reading the records of the walk. It does not look up types again.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- Several `xs:ID` attributes on one element, and a `default` or `fixed` on an `xs:ID`, in 1.1 mode.
- An ID belongs to an element: that of its attribute, or the parent of an element whose value it is. The same ID twice for one element is allowed, for two elements it is `DUPLICATE_ID`.
- IDs and references in lists, unions, derived types and defaults.
- `xs:ENTITY` and `xs:ENTITIES`, also as a default: find out first whether both parsers give access to the entities of the DTD. Nine tests, `id017` to `id021`, need this. If a parser does not, stop and report the options.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `Id.testSet` and `idIDREF.testSet` pass for 1.1, except for the entity tests when those cannot be done.
- `elemZ016` passes for 1.1.
- In 1.0 mode a second `xs:ID` attribute is still `SCHEMA_INVALID`.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Validation against a DTD (ADR-033).

## Risks

- A default counts as an ID in every element that lacks the attribute, so two such elements are a duplicate. That is what the specification asks for, and it will surprise users.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
