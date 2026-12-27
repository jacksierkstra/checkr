---
id: CK-011
title: Translate XSD patterns to JavaScript regular expressions
area: validator
priority: P1
status: todo
depends_on: []
required_context: [src/lib/validator/pipeline/steps/type.ts, src/lib/validator/pipeline/steps/constraints.ts, src/lib/validator/pipeline/steps/attributes.ts, src/lib/xsd/pipeline/steps/facetParser.ts]
optional_context: [docs/research/w3c-conformance.md]
estimate: L
touches_harness: true
---

## Context

XSD has its own regex language (Datatypes, appendix F). Elements with an atomic type use `patternToRegExp` in
`src/lib/validator/utils/xsdPattern.ts`, which translates `\i`, `\c`, `\w` and `\p{L}`; since CK-004, `type.ts` also
anchors them. Lists and attributes still pass the pattern straight to `new RegExp`. Measured on 2026-12-27:

| Pattern | Value | Element | List | Attribute | Should be |
| --- | --- | --- | --- | --- | --- |
| `a` | `xax` | invalid | valid | valid | invalid: a pattern matches the whole value |
| `\i\c*` | `abc` | valid | invalid | invalid | valid |
| `[a-z-[aeiou]]` | `b` | invalid | not measured | invalid | valid |
| `\p{L}` | `b` | valid | invalid | invalid | valid |
| `^a` | `^a` | invalid | not measured | invalid | valid: `^` is a plain character |

On attributes, other forms such as `[\i-[:]]` make `Checkr.validate` throw. On elements they reject every value.
`constraints.ts` checks the pattern of an element a second time, unanchored, so a mismatch can be reported twice.

## Must Follow

- One function turns an XSD pattern into a `RegExp`; all four places call it.
- It works on Node.js 18: the `v` flag needs a newer version.

## Do Not

- Do not add a dependency.

## Deliver

- The translation: anchoring, the `u` flag, `\i`, `\c`, `\p{Is...}` blocks, class subtraction, `^` and `$` as plain characters.
- Unit tests for each row above, on elements and attributes.

## Acceptance Criteria

- Every row above gives the right result.
- No W3C test crashes with an invalid regular expression.

## Out of Scope

- Rejecting a schema because its pattern is invalid (CK-013).

## Risks

- Visible to users: anchoring rejects values that passed before. Release as `fix:` and say so.
- Unicode block and category data differ between the suite and the JavaScript engine; some tests may keep failing.
- A translated pattern can backtrack badly. Watch the run time of the conformance target.

## Dependencies

None. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
