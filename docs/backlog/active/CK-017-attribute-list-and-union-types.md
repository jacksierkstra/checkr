---
id: CK-017
title: Check the list items and union members of attributes
area: validator
priority: P2
status: todo
depends_on: [CK-014]
required_context: [src/lib/validator/pipeline/steps/attributes.ts, src/lib/validator/pipeline/steps/type.ts, src/lib/xsd/pipeline/steps/attributes.ts]
optional_context: [src/lib/xsd/resolvers/modules/TypeResolver.ts]
estimate: M
---

## Context

Split from CK-014. An attribute whose type is an `xs:list` or `xs:union` accepts every value, named or inline. With
`<xs:list itemType="xs:int"/>`, `v="1 x"` is valid on an attribute and gives `TYPE_MISMATCH` on an element.
`XSDAttribute` has no list or union fields, the attribute parser skips both, and the attribute check does not know them.
The facets on a list or union (item count, enumeration, pattern) already apply.

## Must Follow

- Elements and attributes share one check for list items and union members.

## Do Not

- Do not change the error codes that attributes give today.

## Deliver

- List items and union members checked on attributes, for named and inline types.
- Tests through `Checkr.validate`; the limitation removed from `docs/type-system.md`.

## Acceptance Criteria

- `v="1 x"` is rejected for a list of `xs:int`, and `v="1 2"` is valid, with a named and with an inline type.
- `v="x"` is rejected for a union of `xs:int` and `xs:boolean`, and `v="true"` is valid, in both forms.

## Out of Scope

- Named list item types and named union members, which elements do not check either.

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.
- `attributes.ts` in the validator is in the maintainability baseline; fixing a listed finding needs `touches_harness`.

## Dependencies

CK-014.

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
