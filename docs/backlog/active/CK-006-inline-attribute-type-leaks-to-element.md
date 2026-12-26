---
id: CK-006
title: Stop an attribute's inline simpleType from applying to its element
area: xsd
priority: P1
status: todo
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
