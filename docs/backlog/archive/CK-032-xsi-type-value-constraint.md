---
id: CK-032
title: Keep default, fixed and nillable under xsi:type
area: validator
priority: P1
status: done
depends_on: []
required_context: [src/lib/validator/pipeline/steps/xsiType.ts, src/lib/validator/validator.ts, src/lib/validator/utils/elementValue.ts]
optional_context: []
estimate: S
touches_harness: true
---

## Context

`resolveXsiType` returns the type that `xsi:type` names, with only the name of the declared element. What the declaration
says about the element itself is lost. Measured through `Checkr.validate` on 2026-12-27, with `k` of a type derived from
`xs:int` and `D` derived from that type:

| `k` is declared with | Document | Result | Should be |
| --- | --- | --- | --- |
| `default="5"` | `<k xsi:type="D"/>` | `TYPE_MISMATCH` | valid |
| `fixed="5"` | `<k xsi:type="D"/>` | `TYPE_MISMATCH` | valid |
| `fixed="5"` | `<k xsi:type="D">4</k>` | valid | `TYPE_MISMATCH` |
| `nillable="true"` | `<k xsi:type="D" xsi:nil="true"/>` | `NIL_NOT_ALLOWED` | valid |

Found while trying CK-028: it breaks the W3C tests `valueconstraint01101m1` and `valueconstraint01101m3` without this.

## Must Follow

- The declaration decides `default`, `fixed` and `nillable`; the type that `xsi:type` names decides the rest.

## Do Not

- Do not take `block`, `final` or `abstract` from the declaration without a test that shows it is needed.

## Deliver

- The fields above kept, with a test through `Checkr.validate` for each row.
- The matching entry under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result.
- `fixed="5"` with `<k xsi:type="D">5</k>` stays valid.
- No W3C test that passes today fails.

## Out of Scope

- A built-in type in `xsi:type` (CK-030).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- Passing the three fields on was tried: it fixed 1 W3C test and broke none.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

Built: `resolveXsiType` copies `default`, `fixed` and `nillable` from the declaration onto the type that `xsi:type` names.
The resolver already keeps these three through extensions and restrictions, so nothing else changed. Tests in
`xsiType.test.ts` cover every row, for a derived simple type and for a type with `xs:simpleContent`.

Good to know:

- Visible to users in both directions, so release it as `fix:`. An empty element with a `default` or `fixed`, and a nil
  element that is `nillable`, are now valid under `xsi:type`; a value that differs from `fixed` now gives `TYPE_MISMATCH`.
- A default is checked against the type in `xsi:type`, not the declared one, so it can be invalid for a narrower type.
- 1 W3C test was fixed and left the baseline: `valueconstraint00801m1/Negative`. None broke.

Left out: `block`, `final` and `abstract` still come from the named type; no test showed that the declaration's are needed.
