---
id: CK-014
title: Check attributes against their named simple type
area: xsd
priority: P1
status: todo
depends_on: [CK-012]
required_context: [src/lib/xsd/resolvers/modules/ElementResolver.ts, src/lib/validator/pipeline/steps/attributes.ts, src/AGENTS.md]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. With this schema, `<r v="abc"/>` is valid:

```xml
<xs:simpleType name="T"><xs:restriction base="xs:string"><xs:maxLength value="2"/></xs:restriction></xs:simpleType>
<xs:element name="r"><xs:complexType><xs:attribute name="v" type="T"/></xs:complexType></xs:element>
```

The same type written inside the attribute gives `RANGE_VIOLATION`. The resolver replaces the named type of an
element, but never that of an attribute, so none of its facets apply. Measured on 2026-12-27 for enumeration,
pattern, `length`, `minLength`, `maxLength`, `minInclusive`, `minExclusive` and lists.

## Must Follow

- A named type gives the same result on an attribute as the same type written inline.
- It reuses the resolution that elements use, base types included.

## Do Not

- Do not change error codes.

## Deliver

- Attributes resolved against their named simple type: on local and global attributes and in attribute groups.
- Tests through `Checkr.validate` for each facet above.

## Acceptance Criteria

- The document above is rejected with `RANGE_VIOLATION`; `<r v="ab"/>` is valid.
- The same holds when the type restricts another named type.

## Out of Scope

- Pattern syntax (CK-011).

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.
- Attributes may not support list and union types yet. If so, report it and split the brief.

## Dependencies

CK-012, which settles which fields a named type carries. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
