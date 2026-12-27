---
id: CK-015
title: Validate every alternative of a choice
area: validator
priority: P1
status: todo
depends_on: [CK-011]
required_context: [src/lib/validator/validator.ts, src/lib/types/xsd.ts, src/AGENTS.md]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
touches_harness: true
---

## Context

Invalid documents are accepted. With this schema, `<r><c>x</c></r>` is valid:

```xml
<xs:element name="r"><xs:complexType><xs:choice>
  <xs:element name="c" type="xs:int"/>
</xs:choice></xs:complexType></xs:element>
```

`validateChoice` in `validator.ts` counts the alternatives, and nothing checks the element that was chosen.
CK-007 added that check only for an alternative with an inline `xs:simpleType`, marked `hasInlineSimpleType`.
Checking every alternative was tried on 2026-12-27. It fixed 875 W3C tests and broke 257, partly on patterns
(CK-011) and partly on valid documents with nested groups. The baseline may not grow.

## Must Follow

- An alternative gives the same errors as the same element in a sequence, apart from its occurrence.

## Do Not

- Do not apply the `minOccurs` and `maxOccurs` of an alternative when the choice itself repeats.

## Deliver

- `choiceMembers` in `validator.ts` returns every alternative, and `hasInlineSimpleType` is gone.
- Tests through `Checkr.validate` for a built-in, a named simple and a complex type in a choice.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- The document above is rejected with `TYPE_MISMATCH`; `<r><c>1</c></r>` is valid.
- A missing required attribute or child of an alternative is reported.
- No W3C test that passes today fails.

## Out of Scope

- An inline `xs:complexType` on a nested element (CK-008).

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.

## Dependencies

CK-011: many W3C tests put a pattern type in a choice.
Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
