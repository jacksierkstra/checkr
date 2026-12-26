---
id: CK-006
title: Stop an attribute's inline simpleType from applying to its element
area: xsd
priority: P1
status: done
depends_on: []
required_context: [src/lib/xsd/pipeline/steps/restriction.ts, src/lib/xsd/pipeline/steps/list.ts, src/AGENTS.md]
optional_context: []
estimate: S
---

## Context

Valid documents are rejected. With this schema, `<r a="15"/>` fails with `TYPE_MISMATCH` on `<r>`:

```xml
<xs:element name="r"><xs:complexType>
  <xs:attribute name="a"><xs:simpleType>
    <xs:restriction base="xs:int"><xs:minInclusive value="10"/></xs:restriction>
  </xs:simpleType></xs:attribute>
</xs:complexType></xs:element>
```

`ParseRestrictionsStep.execute` in `src/lib/xsd/pipeline/steps/restriction.ts` takes the first
`simpleType` found anywhere below the element, so the attribute's type becomes the element's type. An
element with child elements is affected too. The same schema with a named attribute type works.

## Must Follow

- An element's own inline type is its direct `xs:simpleType` child, never a deeper descendant.

## Do Not

- Do not special-case attributes. Fix the lookup.

## Deliver

- `ParseRestrictionsStep` looks only at direct children for the element's own `simpleType`.
- The same descendant lookup is checked, and fixed where wrong, in the other steps in `src/lib/xsd/pipeline/steps/`.
- Tests through `Checkr.validate` for an element without children, one with child elements, and an inline list type.

## Acceptance Criteria

- The document above is valid; `<r a="5"/>` gives exactly one error, `RANGE_VIOLATION`.
- An element with its own inline `simpleType` still validates against it.

## Out of Scope

- The prefix-based fallback in `list.ts` (CK-001).

## Risks

- Other steps may rely on the descendant lookup for named types, where the step receives the type node itself.

## Dependencies

None. Touches `list.ts`, like CK-001: do not run them in parallel.

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`

## Decision/Outcome

An element's inline type is now its direct child. The lookup lives in
`src/lib/xsd/pipeline/steps/ownNodes.ts`; `ownSimpleType` returns the node itself when a step receives
a named `xs:simpleType`.

- **Same fault, also fixed:** the enumeration, list and union steps; the `complexType`, content, extension
  and restriction lookups in the restriction, extension and simpleContent steps, where a child element's
  type leaked into its parent; and `facetParser.ts`, where an attribute's facets leaked into a
  simpleContent restriction. Facets now come from the restriction itself, or per facet from its anonymous
  base type when it has none.
- **Surprise:** the list and union steps now read a named `xs:simpleType` itself. They used to see only
  a `simpleType` nested in it, so a named list or union was skipped. `PropertyMerger` still drops those
  fields for `type="..."` references; an inline restriction of such a type now gets them.
- **`list.ts` prefix fallback:** kept for CK-001, but limited to direct children. Unchanged it would have
  brought the leak back.
- **`extension.ts`** keeps its own named-type check. Simplifying it fixes a baselined complexity finding,
  which needs `--shrink`, and this brief may not touch the baseline.
- **Left alone:** `parseRestrictionAttributes` in `restriction.ts`, and the `fixed`/`default` lookups by
  name in `extension.ts` and `simpleContent.ts`, still search all descendants for `xs:attribute`. An
  inline `xs:simpleType` on a nested (non-global) element is still not parsed by `nestedElement.ts`.
  Neither has a brief yet.
