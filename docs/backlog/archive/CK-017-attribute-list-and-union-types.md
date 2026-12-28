---
id: CK-017
title: Check the list items and union members of attributes
area: validator
priority: P2
status: done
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

An attribute now has the list and union fields of an element (`XSDVariety`), from its inline type or its named type, base
types included. `varietyFaults` in `validator/pipeline/steps/type.ts` is the one check of items and members. An element
reports a fault as `TYPE_MISMATCH`, as before; an attribute as `ATTRIBUTE_INVALID`, one per invalid item. Tests:
`src/lib/core/attributeSimpleType.test.ts`. W3C: no change, so its baseline is untouched.

What would surprise you:

- An attribute with an inline list or union has no `type`. It used to be `xs:string`, which a restriction reads as "no
  type given" and replaces by the type of the base attribute.
- The brief says that item counts already applied. For an inline restriction of an anonymous list they counted
  characters; they now count items.
- An attribute that an `xs:complexContent` restriction declares again without a type now also takes the whitespace rule
  of the base attribute. Before, `" 1 "` was rejected there for an `xs:int`.

Left out:

- Whitespace around the value of a union is kept on an attribute when its own enumeration and pattern are checked. An
  element trims it. That predates this brief.

Release as `fix:`; documents that passed may now fail.
