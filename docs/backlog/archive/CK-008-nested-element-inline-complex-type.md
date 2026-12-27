---
id: CK-008
title: Validate nested elements against their full inline complexType
area: xsd
priority: P1
status: done
depends_on: [CK-007]
required_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/xsd/pipeline/parser.ts, src/AGENTS.md]
optional_context: [src/lib/xsd/pipeline/steps/extension.ts, src/lib/xsd/pipeline/steps/restriction.ts]
estimate: L
touches_harness: true
---

## Context

Invalid documents are accepted. With this schema, `<r><c/></r>` and `<r><c a="x"/></r>` are valid:

```xml
<xs:element name="r"><xs:complexType><xs:sequence>
  <xs:element name="c"><xs:complexType>
    <xs:attribute name="a" type="xs:int" use="required"/>
  </xs:complexType></xs:element>
</xs:sequence></xs:complexType></xs:element>
```

`parseElement` in `nestedElement.ts` reads only the child elements, choices and wildcard of an inline
`xs:complexType`. The same `c` as a global element goes through every step in `parser.ts` and is checked.
Measured through `Checkr.validate` on 2026-12-26, a nested `c` wrongly accepts:

- a missing required attribute, an invalid attribute value, an undeclared attribute, and a missing
  attribute from an `xs:attributeGroup`;
- a wrong value for a simpleContent extension (`xs:int`) or restriction (`maxLength`);
- a missing required child in a complexContent extension or restriction.

Two parallel paths are worse, because they ignore the inline type completely, child elements included:
`parseChildElements` in `extension.ts` and `parseRestrictionContainer` in `restriction.ts`. In the second,
`parseRestrictionAttributes` searches all descendants, so a required attribute of `c` is demanded on `r`.

## Must Follow

- A nested element's inline type is parsed by the same steps as a global element's.
- All three places use one shared route, extending the one CK-007 adds.

## Do Not

- Do not write a second attribute, simpleContent or complexContent parser.

## Deliver

- Nested elements carry the same type fields as a global element with the same inline `complexType`.
- `parseRestrictionAttributes` reads only the restriction's own attributes.
- Tests through `Checkr.validate` for each case under Acceptance Criteria.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- Each case in Context gives the same error codes for a nested `c` as for a global `c`, and none on `r`.
- A correct `c` is valid in each case, nested one and two levels deep.
- The missing attribute, wrong simpleContent value and missing child are also rejected when `c` is declared
  in a complexContent extension and in a complexContent restriction.
- Nested elements keep their own `minOccurs` and `maxOccurs`, including the defaults inside `xs:choice` and `xs:all`.

## Out of Scope

- Identity constraints (`xs:key`, `xs:unique`, `xs:keyref`) on a nested element, which are ignored too.

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.
- `ParseRootElementStep` defaults `minOccurs` to 0 and turns `maxOccurs="unbounded"` into 1. Running it on
  nested elements would break their occurrence rules.
- The steps would call each other recursively. The import rules forbid cycles.
- The resolvers merge types into children. Check that they resolve extensions and attribute groups there.

## Dependencies

CK-007, which adds the shared route for inline simple types in the same three places.
Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`src/lib/xsd/pipeline/steps/inlineType.ts` holds the steps that read a complexType. `parser.ts` runs them for global
nodes and `parseInlineType` for nested ones, with `parseInlineSimpleType` (CK-007) for the rest. `ParseNestedElementsStep`
gets the function passed in, which avoids the import cycle. The root element step does not run on nested elements.

The extension and restriction steps lost their own container parsers and use `parseContainer` of the nested step. With
the old ones, correct documents would have failed on a nested extension with a `ref`, `xs:any`, a nested sequence or a
repeated choice. Global elements gain this too.

Resolvers and validator, also changed:

- **`TypeExtender`** keeps what the element declares (`nillable`, `form`, ..., shared with `TypeRestrictor` through
  `declaredFields.ts`), `mixed` and its wildcards. An `xs:simpleContent` extension of a named type inherits its attributes.
- **Recursion:** types that were ignored are now resolved, so a type containing itself through a nested extension would
  overflow the stack. `ElementResolver` stops there and leaves the repeated element unchecked. `GroupResolver` no longer
  walks into descendants, because `ElementResolver` does.
- **Circular groups:** a group that references itself with no element in between gives a `PARSE_ERROR`. Through a nested
  element XSD allows it (W3C `addB077`), and it follows the recursion rule above. The owner decided this; ADR-026 says so now.
- **Attribute lengths** count list items and skip `xs:QName` and `xs:NOTATION`, through `measuredAs`. W3C tests that passed
  because the attribute was ignored needed it, and the baseline may not grow. This is a part of CK-014.

**Left as it was, because a W3C test passes for the wrong reason and the baseline may not grow:**

- A `ref` in the extension of a *named* type still becomes an element without a name, so correct documents are rejected.
  Reading it is a matter of deleting the mapping in `extension.ts`, but then `elemZ015` fails until `xs:unique` works on
  nested elements. No brief yet.
- Recursion outside a derived type still ends in a `PARSE_ERROR`. Dropping the `derivations` condition in
  `ElementResolver` fixes it, but then `annotB011` and `xsd013.e`, both invalid schemas, are accepted. No brief yet.

**Surprises:**

- A nested element in a choice is parsed in full but still not checked (CK-015).
- The value of an `xs:simpleContent` extension of a named type is not checked, for global elements either. No brief yet.
- When base and extension both have a wildcard, only that of the base counts.

For the `fix:` release note: documents that passed may now fail on nested elements with an inline complex type.
