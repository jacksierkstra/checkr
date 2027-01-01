---
id: CK-076
title: Take schema documents from the caller, and support xs:import
area: xsd
priority: P1
status: todo
depends_on: [CK-060]
required_context: [docs/adr/ADR-036-schemas-from-the-caller.md, docs/type-system.md]
optional_context: [docs/adr/ADR-021-narrow-public-api.md, docs/research/xsd-11.md]
touches_harness: true
estimate: L
---

## Context

ADR-036: the caller supplies further schema documents through `resolveSchema`. This brief makes the model hold several documents, and uses it for `xs:import`, by far the most common: 898 of the 1,308 W3C
tests for XSD 1.0 that need several documents use only that.

The code assumes one document. `Definitions` has one `root` and one `targetNamespace`, `namespaceOf`, `blockOf` and `finalOf` read defaults from that root, and `mustDeclare`, `isWithin`, `exclusionOf` and
`checkNames` compare with that namespace.

## Must Follow

- Without `resolveSchema` nothing changes: the existing tests pass unchanged, and so do the W3C tests that run today.
- First make each question depend on the document of the node, without a change in behaviour. Then add the second document.
- `XSDParserImpl` gets the documents and `XMLParserImpl` parses them. The validator does not know how many there were.
- A namespace that is not supplied stays in `unloaded`, so that `notLoaded.ts` keeps deciding what is not checked.

## Do Not

- Do not add a test to a W3C baseline or to `scripts/conformance/unreachable.json` without the owner.
- Do not read files or call `fetch` in `src/`.
- Do not follow `xsi:schemaLocation`.

## Deliver

- `resolveSchema` as an option of `Checkr`, typed in the constructor, with `location`, `base` and `namespace` as ADR-036 describes.
- `xs:import`, also of a schema without a target namespace, in a circle, and of one document by two paths.
- The rules of 4.2.3 (Structures 1.0): the namespace of an import differs from that of the schema and is that of the document. A reference to a namespace that the document does not import itself is an error, also when another document does. ADR-034 accepts such a reference; keep that without the option.
- Every check and lookup over all documents: substitution groups, `xsi:type`, wildcards, notations, and identity constraints with a key in another namespace.
- An error in another document names it: the message has its location.
- The W3C runner supplies the files of the suite, and runs the tests that it skips now for a construct that is supported. For a test with several schema documents it makes a schema that imports or includes each.
- Tests through `Checkr.validate`. The README has an example with files and one with a lookup table; `docs/xsd-support.md` and `docs/type-system.md` are up to date.

## Acceptance Criteria

- A document with elements of two namespaces is validated against both schemas.
- A mistake in an imported schema is `SCHEMA_INVALID`. A document that is not well-formed is `PARSE_ERROR`, with its location.
- Two schemas that import each other work.
- A resolver that returns a Promise throws a clear error.
- The outcome has the number of W3C tests that pass and fail for this construct, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- `xs:include`: CK-077. `xs:redefine`: CK-078. `xs:override`: CK-079. With the option, these three give an error that says they are not supported yet, instead of being skipped.

## Risks

- The number of W3C tests that run changes, so both baselines must be made again with `--init`. Only the owner does that: stop and report first.
- 72 tests have an import without a `schemaLocation`, and 98 one with an absolute URL. The runner says which it supplies.
- CK-059 remembers a schema by its text. With a resolver the same text can have other documents behind it: ask for them again and compare, or do not remember.
- `normalizeBuiltinNames` binds the prefix `_xs` in each document. Check that nodes of two documents never share a lookup by prefix.

## Dependencies

CK-060, for the constructor option and the runner with two versions. Changes the W3C runner and its baselines (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
