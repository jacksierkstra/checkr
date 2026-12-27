---
id: CK-035
title: Keep the xs:anyAttribute of an attribute group
area: xsd
priority: P1
status: done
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

**Groups.** `XSDSchema.attributeGroups` holds whole definitions, like `groups`, so the wildcard of a group is kept.
`ElementResolver` combines the wildcard of a type with those of its groups before the base type is merged in
(`GroupResolver.resolveAttributeWildcard`); after that, a group of the base would count as one of the type.

**Namespaces.** `ParseAttributesStep` replaces `##targetNamespace` and `##other` while parsing, because an intersection
needs them. The rules are in `src/lib/xsd/utils/attributeWildcard.ts`. An empty intersection gives `allowAnyAttribute: false`.

**Extensions.** An extension allows what its own wildcard or that of its base allows (Structures, 3.4.2). It used to drop
its own when the base had one, and one with `xs:simpleContent` dropped the namespace of its base. With both, the
`processContents` is now that of the extension.

**Also changed:** `namespace=""` allows nothing, `##targetNamespace` in a schema without a target namespace means no
namespace, and an attribute with the name of a group without attributes is no longer accepted.

W3C: 7 tests fixed, none added. The maintainability baseline lost one entry: `attributes.ts` no longer has a copy of the
namespace check in `unexpectedElements.ts`. That check, for `xs:any`, still takes one URI only (CK-040).

**Left out:** `processContents="strict"` still rejects an attribute that is declared globally.

Release as `fix:`, visible in both directions: documents that were rejected are accepted, and the reverse.
