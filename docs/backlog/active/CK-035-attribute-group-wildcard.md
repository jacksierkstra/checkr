---
id: CK-035
title: Keep the xs:anyAttribute of an attribute group
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [src/lib/xsd/pipeline/parser.ts, src/lib/xsd/resolvers/modules/GroupResolver.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.ts, src/lib/validator/pipeline/steps/attributes.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

`XSDSchema.attributeGroups` holds only the attributes of a group, so an `xs:anyAttribute` in it is lost. A wildcard whose
`namespace` is a list of URIs is compared as one string, so it matches none of them. Measured through `Checkr.validate` on 2026-12-27:

| Type | Document | Result | Should be |
| --- | --- | --- | --- |
| a group with `a` and `xs:anyAttribute` | `<r a="1" z="1"/>` | `ATTRIBUTE_INVALID` | valid |
| a group that references that group | `<r a="1" z="1"/>` | `ATTRIBUTE_INVALID` | valid |
| `xs:anyAttribute namespace="urn:a urn:b"` | an attribute in `urn:a` | `ATTRIBUTE_INVALID` | valid |

## Must Follow

- The wildcard of a type is the intersection of its own `xs:anyAttribute` and those of its groups (Structures, 3.4.2 and
  3.10.6). Its `processContents` is that of its own wildcard, else that of the first group.
- An empty intersection allows no undeclared attribute, also when the type has no attributes: use `allowAnyAttribute: false`
  (see the outcome of CK-025).

## Do Not

- Do not take the first wildcard found: the W3C test `test007/test.2.n` has two groups that share no namespace.

## Deliver

- The wildcard of attribute groups kept, in a type, an extension, a restriction and a nested group.
- Lists of URIs, `##targetNamespace` and `##local` in the `namespace` of `xs:anyAttribute`.
- Tests through `Checkr.validate` for each row, and for an intersection that is empty and one that is not.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result; with the list, an attribute in `urn:c` is rejected.
- With the groups `namespace="urn:a"` and `namespace="urn:b"` in one type, an attribute in `urn:a` is rejected.
- A restriction that references a group with a wildcard has that wildcard.
- No W3C test that passes today fails.

## Out of Scope

- `processContents="strict"` with an attribute that is declared globally.
- `xs:any` (CK-040).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
