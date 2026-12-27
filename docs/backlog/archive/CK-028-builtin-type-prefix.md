---
id: CK-028
title: Recognise built-in types under any prefix
area: xsd
priority: P1
status: done
depends_on: [CK-026, CK-027, CK-032]
required_context: [src/lib/xsd/pipeline/parser.ts, src/lib/xsd/utils/builtinBase.ts, src/lib/validator/pipeline/steps/idSemantics.ts]
optional_context: [docs/type-system.md, docs/adr/ADR-007-dual-namespace-lookup.md]
estimate: L
touches_harness: true
---

## Context

Invalid documents are accepted. The validator knows built-in types only by the literal prefix `xs:`. Measured through
`Checkr.validate` on 2026-12-27; `xsd:`, `q:` and no prefix, each bound to the XSD namespace, give the same result:

| Declaration | Document | With `xs:` | With any other prefix |
| --- | --- | --- | --- |
| element of type `int` | `abc` | `TYPE_MISMATCH` | valid |
| attribute of type `int` | `abc` | `ATTRIBUTE_INVALID` | valid |
| `int` with `maxInclusive` 5 | `9` | `RANGE_VIOLATION` | valid |
| attribute of type `ID` | the same value twice | `DUPLICATE_ID` | valid |

Tried on 2026-12-27 on top of CK-020, by rewriting `type`, `base`, `itemType` and `memberTypes` to `xs:` when their prefix
is bound to the XSD namespace. It fixed 155 more W3C tests, including the 6 `idConstrDefs` tests that CK-020 added to the
baseline. It broke 24, all through faults that `xs:` schemas already have: 15 are CK-026 and 9 are CK-027.
Tried again after those two, together with CK-032: it fixed 217 tests and broke only the two named below.

## Must Follow

- A type name is built-in when its prefix is bound to the XSD namespace where the name is written, whatever the prefix.
- `gMonth002_2061.v` and `gMonth004_2063.v` will fail: they expect `--03--` to be a valid `xs:gMonth`, against the later W3C
  decision that CK-026 follows. The owner approved adding these two, and no others, to the W3C baseline on 2026-12-27.
- The names are resolved in one place, while parsing. The rest of the code keeps seeing `xs:`.

## Do Not

- Do not add `xsd:` to the lists of names in the validator.
- Do not change the schema document the caller passed in, or the text of an error message beyond the type name.

## Deliver

- The resolution above, and the special cases for `xsd:` in `builtinBase.ts` removed.
- Tests through `Checkr.validate` for each row, with `xsd:`, another prefix, no prefix, and a prefix that is declared on
  the element itself.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- Every row above gives the `xs:` result under every prefix.
- `UNRESOLVED_IDREF` is reported for `xsd:IDREF` and `xsd:IDREFS`.
- A type of the schema itself that is named `string` or `ID` is not taken for the built-in one.
- No W3C test that passes today fails, except the two under "Must Follow".

## Out of Scope

- Types named in `xsi:type` in the document (CK-030).

## Risks

- Highly visible to users: every schema that writes `xsd:` or no prefix gets value checks it never had. Release as
  `fix:` and say so clearly.
- Two tests in `src/lib/xsd/parser.test.ts` expect the literal `xsd:string` in the parsed schema and need `xs:string`.

## Dependencies

CK-026, CK-027 and CK-032: without them valid documents are rejected and the conformance check fails. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

Built: `normalizeBuiltinNames` (`src/lib/xsd/utils/builtinNames.ts`) runs once, right after the schema text is parsed. It
rewrites `type`, `base`, `itemType` and `memberTypes` to `xs:` when the prefix is bound to the XSD namespace on that node.
The `xsd:` special cases are gone from `builtinBase.ts`, `typeDerivation.ts`, `TypeResolver` and `TypeRegistry`, and the
separate prefix lookup from `inlineSimpleType.ts`. Tests: `src/lib/core/builtinTypePrefix.test.ts`.

Good to know:

- Release it as `fix:` and say so clearly: a schema that writes `xsd:`, another prefix or none now gets the checks on
  values, ranges, IDs and references that `xs:` already had, so documents that passed may fail.
- When `xs` itself is bound to another namespace, the prefix is dropped, so that the name is not taken for a built-in one.
- An `xs:` name never finds a type of the schema any more. Before, `xs:string` picked up a schema type called `string`,
  and `xs:date` a global element called `date`.
- In an invalid schema that has the XSD namespace as its default and refers to its own type `Foo` without a prefix, the
  name means `xs:Foo`. It used to find `Foo`; now nothing is checked there, and no error is given (CK-013).
- 218 W3C tests were fixed and left the baseline. `gMonth002_2061.v` and `gMonth004_2063.v` were added to it by hand, as
  the owner approved above; no other test broke.

Left out: a prefix in `xsi:type` is still compared with `xs` and `xsd` (CK-030). `TypeRegistry.resolveNamespacePrefix` still
knows `xsd`; only its own unit test calls it, and it was unused before this change.
