---
id: CK-027
title: Check xsi:type against a declared simple type
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/xsiType.ts, src/lib/validator/validator.ts, src/lib/xsd/resolvers/ModularTypeReferenceResolver.ts]
optional_context: [src/lib/validator/pipeline/steps/xsiType.test.ts]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. `resolveXsiType` skips the derivation check when the declared type is a built-in. By then
a named simple type has been replaced by its built-in base, so the check is skipped for it too. Measured through
`Checkr.validate` on 2026-12-27, where `A` restricts `base`, `base` restricts `xs:int`, and `B` restricts `xs:string`:

| Declared type | `xsi:type` | Value | Result | Should be |
| --- | --- | --- | --- | --- |
| `A` | `base` | `9` | valid | invalid: `base` does not derive from `A` |
| `A` | `B` | `x` | valid | invalid: `B` does not derive from `A` |
| `xs:int` | `B` | `x` | valid | invalid: `B` does not derive from `xs:int` |

With base `xsd:int` the first two are rejected today, and 9 W3C tests rely on that. They start failing as soon as CK-028
treats `xsd:int` as `xs:int`: `addB114.i` and `elemT019.i`, `031`, `033`, `034`, `035`, `036`, `037` and `047`.

## Must Follow

- The type in `xsi:type` must be the declared type or derive from it, whether the declared type is built-in or named.

## Do Not

- Do not reject any derived type for a declared `xs:anyType`, or a simple type for `xs:anySimpleType`.

## Deliver

- The name of the declared type survives resolution, and the derivation check uses it.
- Tests through `Checkr.validate` for each row, and for the documents that must stay valid.

## Acceptance Criteria

- Every row above is rejected with `TYPE_MISMATCH`.
- A type that does derive from the declared one is accepted, and its facets are still checked.
- A `block` on the declared element still gives `DERIVATION_BLOCKED`.
- The 9 schemas named above, rewritten to the prefix `xs:`, still reject their documents.

## Out of Scope

- A built-in type in `xsi:type` (CK-030).

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

Built: named types carry `derivation` (base and method, read by `ParseDerivationStep`), and an element whose named simple
type is replaced by its built-in base keeps the name in `declaredType`. `src/lib/validator/utils/typeDerivation.ts` walks
from the `xsi:type` up to `xs:anyType`, including the built-in hierarchy, and `resolveXsiType` looks for the declared type.

Good to know:

- `block` now covers every step between the two types, not only the last one, and naming the declared type itself is never
  blocked. A blocked method is reported before a missing derivation, so a type that has both still gives `DERIVATION_BLOCKED`.
- A named type with `xs:simpleContent` holds no value type of its own. `xsi:type` gives it the nearest simple type in
  its ancestry; without that `addB114.i` is accepted, because its type does derive from the declared one.
- `xsd:int` as declared type is checked too. The other prefixes follow the same path once CK-028 rewrites them.
- 4 W3C tests were fixed and left the baseline: `elemT016.v`, `elemT044.v`, `elemT058.v` and `test003/test.4.n`.
- `resolveXsiType` got simpler, so its complexity finding left `scripts/maintainability/baseline.json` through `--shrink`.
- The 9 schemas were rewritten to `xs:` and run once by hand; the tests in `xsiType.test.ts` cover the same cases.

Left out, listed under "Known Limitations" in `docs/type-system.md`: a member type for a declared union, elements with an
inline type, and the attributes and restriction facets of a named type with `xs:simpleContent`.
