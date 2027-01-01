---
id: CK-078
title: Support xs:redefine
area: xsd
priority: P2
status: done
depends_on: [CK-077]
required_context: [docs/adr/ADR-036-schemas-from-the-caller.md, docs/type-system.md]
optional_context: [docs/research/xsd-11.md]
touches_harness: true
estimate: M
---

## Context

`xs:redefine` includes a document and replaces some of its types and groups by ones that derive from the original (Structures 1.0, 4.2.2). XSD 1.1 deprecates it but keeps it. Of the 152 W3C tests for XSD 1.0 that use only this, 49
give the wrong verdict today.

## Must Follow

- Without `resolveSchema` nothing changes: the existing tests pass unchanged, and so do the W3C tests that run today.
- Everything that refers to the name gets the new definition, also in the included document. Only the redefinition itself sees the original.

## Do Not

- Do not add a test to a W3C baseline or to `scripts/conformance/unreachable.json` without the owner.
- Do not copy or expand the original (ADR-035).

## Deliver

- Types that extend or restrict themselves in an `xs:redefine`.
- Groups and attribute groups that refer to themselves once, or restrict the original.
- The rules: the original exists, the new type derives from it, and a group refers to itself at most once with `minOccurs` and `maxOccurs` 1.
- `checkCycles` and `checkNames` know that these references and names are allowed.
- The W3C tests that use it run. Tests through `Checkr.validate`, and the documentation up to date.

## Acceptance Criteria

- An element of the included document whose type is redefined is validated by the new type.
- A redefinition of a type that does not exist is `SCHEMA_INVALID`.
- The outcome has the number of W3C tests that pass and fail for this construct, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- `xs:override`: CK-079.

## Risks

- Two documents that redefine the same type, or a redefinition of a redefinition, have an outcome that depends on the order. The specification is unclear in places: report what the tests expect.

## Dependencies

CK-077. Changes the W3C baselines (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

`findRedefinitions` (`src/lib/xsd/redefinitions.ts`) finds what each redefinition replaces and hides that from all names. Only the reference of a redefinition to its own name still gives the
original, which `Definitions` looks up first. Nothing is copied.

- W3C: 182 more tests run for XSD 1.0 and 201 for XSD 1.1. All pass but `anyURI_a004_1339.i`, which the owner put in `unreachable.json` for both versions on 2027-01-02: it expects a valid
  document to be invalid. The owner made both baselines again with `--init`; their lists of failing tests are the same, 0 and 12.
- No test for 1.0 is skipped for a missing construct any more. 95 tests for 1.1 still need `xs:override`.
- The JavaScript in `dist` grows by 2.2%, from 364,992 to 372,893 characters without the source map comments.
- The benchmark, which uses one schema document, shows no clear change.

What would surprise you:

- An `xs:redefine` that is not supplied is only an error when it redefines something (Structures 1.1, 4.2.4). ADR-036 now says so.
- A redefinition of a redefinition derives from the last one. Two schemas that redefine the same thing declare its name twice, which is an error.
- Two schemas may redefine different things in each other: the disputed test `schU1` expects that. Two redefinitions that replace each other are an error, as `s4_2_4si01` expects.
