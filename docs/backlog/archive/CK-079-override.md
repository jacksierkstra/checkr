---
id: CK-079
title: Support xs:override
area: xsd
priority: P2
status: done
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

`findOverrides` (`src/lib/xsd/overrides.ts`) finds which declaration takes the place of which, in the schema that an `xs:override` names and in all that one includes or overrides. Nothing
is copied: a schema that is there in two versions always declares some name in two ways, which is an error.

- An `xs:override` that is not supplied is skipped, as the specification says (Structures 1.1, 4.2.5). ADR-036 first made it an error and is amended, like for `xs:include`.
- W3C: 95 more tests run for XSD 1.1 and all pass. No test is skipped for a missing construct any more. Nothing changes for XSD 1.0.
  The owner made the baseline for 1.1 again with `--init` on 2027-01-02; its list of 12 failing tests is the same.
- `over015.n02` showed that names in values were compared without their namespace, in both versions. That is fixed on its own in `403c1aa`.
- The runner leaves out a schema document with a `role` such as `overridden`: the principal one asks for it.
- The JavaScript in `dist` grows by 1.4%, from 373,940 to 379,235 characters without the source map comments. The benchmark shows no clear slowdown.

What would surprise you:

- A new declaration gets defaults such as `elementFormDefault` from the schema that it is put in, but looks up prefixes and each `xs:import` where it is written. `over029` expects the latter.
- The declaration that is replaced must still have a valid structure, although the specification does not ask for that.
- Without `resolveSchema`, XSD 1.1 mode now skips an `xs:override` instead of rejecting it, as ADR-028 and ADR-036 say.
