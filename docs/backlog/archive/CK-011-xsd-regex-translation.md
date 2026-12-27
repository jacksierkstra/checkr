---
id: CK-011
title: Translate XSD patterns to JavaScript regular expressions
area: validator
priority: P1
status: done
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

`patternToRegExp` in `src/lib/validator/utils/xsdPattern.ts` translates the XSD dialect token by token, for elements,
lists, attributes and `constraints.ts`. Where the caller needs only yes or no, it goes through `matchesPattern`.

- **Class subtraction** becomes a lookahead: `[a-z-[aeiou]]` is "not a vowel, then a-z". No `v` flag is needed.
- **Blocks** come from a table of the names in XSD 1.0 (`unicodeBlocks.ts`), with the ranges of current Unicode.
  `PrivateUse` covers only the first private area.
- **`\d`, `\s`, `\w`, `.`** and their opposites follow XSD, not JavaScript: `\d` takes any decimal digit. `\w` still takes
  the underscore, which XSD excludes: schemas rely on it.
- **Duplicates are gone.** `constraints.ts` checks a pattern only when `validateType` does not: for a union, or without
  a type. Length errors can still be reported twice.
- **A list** is matched with single spaces between its items.
- **A pattern that cannot be run** rejects every value, now on attributes too. JavaScript-only syntax such as `(?:` and
  `\b` still works; rejecting it is CK-013.

W3C: no crash is left, and the baseline shrank from 8924 to 8650 tests; Node.js 18 and 26 agree. The Microsoft
regex set still accepts 688 invalid documents; the ones inspected never reach the pattern, which sits behind a choice
(CK-015) or a named attribute type (CK-014). Run directly against `patternToRegExp`, 1,116 of that set's 1,142 documents
give the expected verdict. Many of the other 26 look like newer Unicode data; they were not analysed one by one.

**Left as it was:** `validateType` trims an `xs:string` before matching, so ` x` fails `[^0-9]x` (`elemU017`). No brief yet.

For the `fix:` release note: patterns on lists and attributes must now match the whole value, and `^` and `$` are plain
characters everywhere. A schema that writes `^[A-Z]+$` rejects values it accepted before: remove the anchors.
