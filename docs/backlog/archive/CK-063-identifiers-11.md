---
id: CK-063
title: Apply the rules for xs:ID and xs:ENTITY of XSD 1.1
area: validator
priority: P2
status: done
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
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `Id.testSet` and `idIDREF.testSet` pass for 1.1, except for the entity tests (Out of Scope).
- `elemZ016` passes for 1.1.
- In 1.0 mode a second `xs:ID` attribute is still `SCHEMA_INVALID`.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Validation against a DTD (ADR-033).
- Whether an `xs:ENTITY` or `xs:ENTITIES` names an entity of the DTD. The DOM does not give them: `@xmldom/xmldom` only has the text of the DTD, and jsdom has nothing. The owner decided on 2027-01-01
  that these types stay as they are. Nine tests, in `id017` to `id021`, need this and stay in the baseline; the outcome lists them, and `docs/xsd-support.md` names the gap.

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

XSD 1.1 mode has all that Deliver lists. `identifierErrors` now collects the elements that each `xs:ID` belongs to, instead of a count. Lists, unions, derived types and defaults were already
read from the records of the walk, so they only needed the checks of the schema to let them through.

- W3C: 110 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 122 to 12 tests. `idIDREF.testSet`, `elemZ016` and `idZ011` pass. XSD 1.0 has the same results.
- Nine entity tests stay in the baseline, as the owner decided: `id017.n01`, and `n01` and `n02` of `id018`, `id019`, `id020` and `id021`. `docs/xsd-support.md` names the gap.
- The JavaScript in `dist` grows by 0.4%, from 352,519 to 353,913 characters without the source map comments.
- The benchmark, which runs in 1.0 mode, shows no clear change.

What would surprise you:

- An `xs:ID` as the value of the root element belongs to no element, so it is an error in 1.1 (`s3_3_4ii26`, `s3_3_4ii27`). It gets the code `UNRESOLVED_IDREF`, because there is no public
  code of its own for it.
- `id022` is about identity constraints: in 1.1 a list of one item is the same value as that item. `valueKey` does this for keys. `isSame`, for enumerations and fixed values, does not.
- The message of `DUPLICATE_ID` no longer says how often the ID is there, in both versions: with defaults that is not what the document shows. `actual` has the number, which in 1.1 is that of elements.
- One test for 1.1 mode changed: `alternatives.test.ts` expected a duplicate for two children of one parent, which 1.1 allows. No test of 1.0 mode changed.
