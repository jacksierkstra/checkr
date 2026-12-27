---
id: CK-015
title: Validate every alternative of a choice
area: validator
priority: P1
status: done
depends_on: [CK-011, CK-028, CK-034, CK-035, CK-036, CK-037, CK-038, CK-039]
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
(CK-011) and partly on valid documents with nested groups.

Tried again after CK-029: it fixed about 650 and broke 34. Of those, 15 come from `validateChoice`, which counts elements
and ignores the occurrence of the alternative itself. Sending every choice with `maxOccurs` 1 through
`validateSequenceRepetition` fixes them. The other faults have nothing to do with choices, which only hid them: they are the
briefs this one depends on.

## Must Follow

- An alternative gives the same errors as the same element in a sequence, apart from its occurrence.
- `attgD034.v` and `attP031.i` will fail: they pass only because alternatives are not checked. The first needs a second
  schema document (ADR-009), the second expects a prohibited attribute to be accepted. The owner approved adding these two,
  and no others, to the W3C baseline on 2026-12-27.

## Do Not

- Do not apply the `minOccurs` and `maxOccurs` of an alternative when the choice itself repeats.

## Deliver

- `choiceMembers` in `validator.ts` returns every alternative, and `hasInlineSimpleType` is gone.
- Tests through `Checkr.validate` for a built-in, a named simple and a complex type in a choice.
- The matching entry under "Known Limitations" in `docs/type-system.md` is removed.

## Acceptance Criteria

- The document above is rejected with `TYPE_MISMATCH`; `<r><c>1</c></r>` is valid.
- A missing required attribute or child of an alternative is reported.
- An alternative with its own `minOccurs` or `maxOccurs` is counted by it, in a choice that occurs once.
- No W3C test that passes today fails, except the two under "Must Follow".

## Out of Scope

- An inline `xs:complexType` on a nested element (CK-008).

## Risks

- Visible to users: documents that passed may now fail. Release as `fix:` and say so.

## Dependencies

CK-011: many W3C tests put a pattern type in a choice. The others: each fixes W3C tests that fail as soon as alternatives
are checked.
Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

`choiceMembers` returns every alternative and `hasInlineSimpleType` is gone. A choice with `maxOccurs` 0 or 1 is now divided
by `validateSequenceRepetition` (see `isDivided`), which applies the occurrence of each alternative. `validateChoice` only
counts the elements of a choice that repeats. Tests: `src/lib/core/choiceAlternatives.test.ts`.

What would surprise you:

- The message of a `CHOICE_VIOLATION` for a choice that occurs once changed. The code did not.
- A choice whose alternatives may all be absent (`minOccurs="0"`) now accepts an empty element.
- In a repeated choice the occurrence of an alternative is still ignored, unless a group is nested in the choice or a name
  is declared elsewhere in the type too: such a choice was already divided.

W3C: 742 tests fixed, and the pass rate in `README.md` is updated. `attgD034.v` and `attP031.i` newly fail. They were added
to `scripts/conformance/baseline.json` by hand after `--shrink`, as approved under "Must Follow"; no other test newly fails.

Release as `fix:`: documents with a wrong value, attribute or child in an alternative of a choice are now rejected.
