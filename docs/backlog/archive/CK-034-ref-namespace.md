---
id: CK-034
title: Look for what a ref names in the target namespace
area: xsd
priority: P1
status: done
depends_on: [CK-028, CK-033]
required_context: [src/lib/xsd/resolvers/modules/RefResolver.ts, src/lib/xsd/pipeline/parser.ts, src/lib/xsd/pipeline/steps/attributes.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

Correct documents are rejected and wrong ones accepted. A `ref` names a global element or attribute, which is always in the
target namespace. After `RefResolver` nothing shows that the declaration came from a `ref`, so `applyNamespaceToElement` and
`applyNamespaceToAttribute` apply `elementFormDefault` and `attributeFormDefault` to it. Both default to `unqualified`, so
this hits every schema with a target namespace that leaves them out. Measured through `Checkr.validate` on 2026-12-27,
with the prefix `p` bound to the target namespace:

| Schema | Document | Result | Should be |
| --- | --- | --- | --- |
| `<xs:element ref="e"/>` | `<p:r><p:e>1</p:e></p:r>` | `MISSING_REQUIRED_ELEMENT`, `UNEXPECTED_ELEMENT` | valid |
| `<xs:element ref="e"/>` | `<p:r><e>1</e></p:r>` | valid | the two errors above |
| `<xs:attribute ref="g"/>` | `<p:r p:g="1"/>` | `ATTRIBUTE_INVALID` | valid |
| `<xs:attribute ref="g"/>` | `<p:r g="1"/>` | valid | `ATTRIBUTE_INVALID` |
| `<xs:attribute ref="g" fixed="12"/>`, any namespace | `<r g="1"/>` | valid | `ATTRIBUTE_INVALID` |

The first two give the same result in a named type, a restriction, a choice and an `xs:group`; the next two also in an
`xs:attributeGroup`. In the last row, `parseAttribute` ignores `fixed` next to a `ref`.

## Must Follow

- A declaration reached through a `ref` is in the target namespace, whatever the form defaults say.
- A `fixed` next to an attribute `ref` applies, and wins over that of the global attribute.

## Do Not

- Do not accept both the qualified and the unqualified name.

## Deliver

- The rows above fixed, with tests through `Checkr.validate` in place, in a named type, a restriction, a choice, a group and
  an attribute group.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result, and the same with both form defaults set to `qualified`.
- A schema without a target namespace gives the same results as before.
- No W3C test that passes today fails.

## Out of Scope

- A `ref` to another namespace, such as `xml:lang` (ADR-009).
- A `ref` in the extension of a named type, which has its own entry under "Known Limitations".

## Risks

- Visible to users in both directions. Release as `fix:` and say so. Schemas that only worked with unqualified names will now
  reject those documents.
- Setting `form` to `qualified` in `RefResolver` was tried: it fixed 49 W3C tests and broke 6 that pass today by accident.
  `AD_type00101m1_n`, `AD_type00101m2_n`, `term00101m1_n` and `typeDef00301m1_n` need CK-028, `attZ009.i` needs CK-028 and
  CK-033, and `au_valconstr00101m1/Negative` needs the last row above.

## Dependencies

CK-028 and CK-033, see Risks. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

Built: `RefResolver` gives what a `ref` names the form `qualified`, so the form defaults no longer apply to it. A `fixed`
next to an attribute `ref` is parsed and wins over that of the global attribute. Tests: `src/lib/core/refNamespace.test.ts`.

Good to know:

- Release it as `fix:` and say that it works both ways: with a target namespace, the qualified name is now accepted and the
  unqualified one is rejected.
- An `xsi:type` is resolved during validation, after the namespaces are applied. The parser therefore also puts the global
  attributes in the target namespace, or a `ref` in such a type would still look for the unqualified name.
- `ParseNestedElementsStep` marks an element `ref` as qualified too, because the resolver keeps the unresolved `ref` of an
  element that contains itself in a derived type.
- 54 W3C tests were fixed and left the baseline; none broke.

Left out: attributes are merged by local name, so a named type with both a `ref` and a local attribute of one name keeps only
the last. That was already so, but which documents it rejects has changed: `<r g="1"/>` was accepted and is now rejected when
the `ref` comes last. It is a new entry under "Known Limitations" in `docs/type-system.md`, without a brief.
