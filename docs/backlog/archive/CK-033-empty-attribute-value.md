---
id: CK-033
title: Check the value of an empty attribute
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/attributes.ts, src/lib/validator/pipeline/steps/attributes.test.ts]
optional_context: []
estimate: S
touches_harness: true
---

## Context

`validateAttributes` and `validateAttrType` skip an attribute whose value is empty, and a required one that is empty counts
as missing. Measured through `Checkr.validate` on 2026-12-27:

| Attribute `a` | Document | Result | Should be |
| --- | --- | --- | --- |
| `xs:int` | `<r a=""/>` | valid | `ATTRIBUTE_INVALID` |
| `xs:string` with `minLength` 1 | `<r a=""/>` | valid | `RANGE_VIOLATION` |
| `xs:string`, required | `<r a=""/>` | `ATTRIBUTE_MISSING` | valid |
| `xs:int`, required | `<r a=""/>` | `ATTRIBUTE_MISSING` | `ATTRIBUTE_INVALID` |

## Must Follow

- An attribute is missing only when it is absent. An empty value is checked like any other.

## Do Not

- Do not apply a `default` to an attribute that is present and empty.

## Deliver

- The checks above, with a test through `Checkr.validate` for each row.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- An empty `xs:string` or `xs:anyURI` attribute stays valid.
- No W3C test that passes today fails.

## Out of Scope

- Empty elements: CK-026 did those.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- Removing the three guards was tried: it fixed 20 W3C tests and broke none.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

Built: the three guards in `src/lib/validator/pipeline/steps/attributes.ts` are gone. A required attribute is missing only
when it is absent, and an empty value gets the type and facet checks of any other value. Tests: `attributes.test.ts`.

Good to know:

- Release it as `fix:` and say that it works both ways: an empty required `xs:string` is now valid, and an empty value for
  a type or facet that does not allow it is now an error.
- A value of only whitespace is handled the same way: it is normalised first, so `" "` for an `xs:int` is an error.
- A required attribute that is empty now gives the code of its value, such as `ATTRIBUTE_INVALID`, not `ATTRIBUTE_MISSING`.
- An empty `default` on an absent attribute is checked too, as every other `default` already was.
- 20 W3C tests were fixed and left the baseline; none broke.

Left out: nothing.
