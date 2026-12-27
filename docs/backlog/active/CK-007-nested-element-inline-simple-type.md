---
id: CK-007
title: Validate nested elements against their inline simpleType
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/xsd/pipeline/steps/ownNodes.ts, src/AGENTS.md]
optional_context: [src/lib/xsd/pipeline/steps/extension.ts, src/lib/xsd/pipeline/steps/restriction.ts]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. With this schema, `<r><c>abcdef</c></r>` is valid:

```xml
<xs:element name="r"><xs:complexType><xs:sequence>
  <xs:element name="c"><xs:simpleType>
    <xs:restriction base="xs:string"><xs:maxLength value="2"/></xs:restriction>
  </xs:simpleType></xs:element>
</xs:sequence></xs:complexType></xs:element>
```

The same `c` as a global element, or with a named type, is rejected with `RANGE_VIOLATION`. Global nodes
go through the whole step pipeline in `src/lib/xsd/pipeline/parser.ts`. Nested elements are read by
separate code that copies attributes such as `type` and never looks at an `xs:simpleType` child:

- `parseElement` in `nestedElement.ts`: sequence, choice, all, named groups and named complex types;
- `parseChildElements` in `extension.ts`: elements added by a complexContent extension;
- `parseRestrictionContainer` in `restriction.ts`: elements in a complexContent restriction.

Measured through `Checkr.validate` on 2026-12-26: all three accept the value above. Through the first,
enumeration, range, list and union types are ignored too. Found during CK-006.

## Must Follow

- One shared function reads an element's inline type; all three places call it.
- It reuses the existing steps for restriction, enumeration, list and union.

## Do Not

- Do not write a second facet, list or union parser.
- Do not restructure the three container parsers.

## Deliver

- Nested elements carry the same type fields as a global element with the same inline `simpleType`.
- Tests through `Checkr.validate` for each case under Acceptance Criteria.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- The document above gives the same error codes for `c` as a global `c` does; `<r><c>ab</c></r>` is valid.
- The same holds for `c` in a choice, an `xs:all`, a named group, a named complex type, two levels deep,
  a complexContent extension and a complexContent restriction.
- For a nested element, a wrong value is rejected and a right one accepted for: an enumeration, `minInclusive`
  on `xs:integer`, a list of `xs:int`, a union of `xs:int` and `xs:boolean`, and a restriction of a named simple type.

## Out of Scope

- An inline `xs:complexType` on a nested element: most of it is ignored as well (CK-008).
- Range facets on `xs:int` and other derived integer types (CK-004). Test ranges with `xs:integer`.

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.
- The resolvers merge types into children. Check that they keep the new fields, list and union included.

## Dependencies

None. Touches `extension.ts` and `restriction.ts`: do not run it in parallel with another brief that does.
Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
