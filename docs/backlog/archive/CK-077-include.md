---
id: CK-077
title: Support xs:include
area: xsd
priority: P1
status: done
depends_on: [CK-076]
required_context: [docs/adr/ADR-036-schemas-from-the-caller.md, docs/type-system.md]
optional_context: [docs/research/xsd-11.md]
touches_harness: true
estimate: M
---

## Context

`xs:include` adds the declarations of another document with the same target namespace. An included document without a target namespace takes that of the document that includes it (Structures 1.0, 4.2.1). 14 of the 84 W3C tests for
XSD 1.0 that use only this give the wrong verdict today, and 30 of 117 for XSD 1.1.

## Must Follow

- Without `resolveSchema` nothing changes: the existing tests pass unchanged, and so do the W3C tests that run today.
- A document without a target namespace that two others include counts once for each of their namespaces.

## Do Not

- Do not add a test to a W3C baseline or to `scripts/conformance/unreachable.json` without the owner.
- Do not rewrite the text of a document.

## Deliver

- `xs:include` through `resolveSchema`, in a chain and in a circle.
- The namespace of an included document without one, for its declarations and for its references without a prefix.
- An error when the document has another target namespace or is not a schema. One that is not supplied is skipped.
- The same name in two different documents is a duplicate. The same document by two paths is not.
- In 1.1 mode, `defaultAttributes` and `xs:defaultOpenContent` hold for the document that has them, when CK-064 and CK-068 are done.
- The W3C tests that use it run. Tests through `Checkr.validate`, and the documentation up to date.

## Acceptance Criteria

- A schema split in two gives the same results as the same schema in one document.
- One document without a target namespace, included from two namespaces, declares its elements in both.
- A missing document is skipped, with and without the option (ADR-036).
- The outcome has the number of W3C tests that pass and fail for this construct, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- `xs:redefine` and `xs:override`.

## Risks

- The model finds declarations by node. A document that counts for two namespaces needs two sets of nodes: parse it again for the second.

## Dependencies

CK-076. Changes the W3C baselines (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

`SchemaLoader` also follows each `xs:include`. An included schema without a target namespace is parsed once for each namespace that it gets, and `namespaceOfReference` puts its references
without a prefix in that namespace.

- The owner decided on 2027-01-02 that an `xs:include` that is not supplied is skipped, as the specification says (Structures 1.1, 4.2.3). ADR-036 first made it an error and is amended.
  Six W3C tests expect this.
- W3C: 96 more tests run for XSD 1.0 and all pass. For XSD 1.1 142 more run and 129 pass. The other 13, `IRI.testSet`, need entities of a DTD, which `@xmldom/xmldom` does not expand. The
  owner put them in `unreachable.json` and made both baselines again with `--init`; their lists of failing tests are the same, 0 and 12.
- 182 tests for 1.0 and 296 for 1.1 still need `xs:redefine` or `xs:override`.
- The JavaScript in `dist` grows by 0.7%, from 362,398 to 364,992 characters without the source map comments.
- The benchmark, which uses one schema document, shows no clear change.

What would surprise you:

- After an `xs:include` that is not supplied, a name that is not found in that namespace is not reported, so a forgotten file can hide mistakes. The README says so.
- With jsdom the schema of `IRI.testSet` loads, but 6 of its 13 tests still fail, because the entities are expanded wrongly.
