---
id: CK-044
title: Reject a schema with an invalid pattern
area: xsd
priority: P2
status: done
depends_on: [CK-042]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/utils/xsdPattern.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

A pattern that cannot be run rejects every value with `PATTERN_MISMATCH`. A pattern that JavaScript runs but XSD does not
allow is accepted. Decision: ADR-034.

## Must Follow

- The grammar is Datatypes 1.0, appendix F.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- `SCHEMA_INVALID` for both kinds.
- The code that reports an unusable pattern per value removed, and its entry under "Known Limitations".
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- The pattern `[a` gives one `SCHEMA_INVALID`, and no `PATTERN_MISMATCH`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- Checkr accepts some escapes that XSD leaves undefined on purpose, because schemas rely on them. If a W3C test needs one
  rejected, stop and report.

## Dependencies

CK-042. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

`patternToRegExp` in `src/lib/xsd/utils/xsdPattern.ts` now throws for everything that appendix F does not allow, and `checkStructure`
calls it for the `value` of each `xs:pattern`. The validator no longer handles an unusable pattern.

- W3C: 617 tests fixed and none newly failing; 35,480 to 36,097 of 38,098 pass.
- JavaScript in `dist`: 507,491 to 509,272 bytes (+1.8 kB), measured after `npm run clean`.
- Benchmark: no measurable change (about 8.5 ms cold, 0.25 ms repeated), but its schema has no pattern. With 10 patterns and 200
  values to match, a repeated call takes about 1.80 ms instead of 1.74 ms.

What would surprise you:

- JavaScript still finds most mistakes. `?` becomes `{0,1}`, so that `a+?` and `(?:a)` are errors there too. The pattern is
  compiled on its own first, because the group that goes around it would make `a)(b` correct.
- Several `xs:pattern` elements are joined with `(a)|(b)`, because XSD does not have `(?:a)`.
- A pattern is checked with its spaces: ` +` is correct, `+` is not.
- A backslash before any character that is no letter or digit, such as `\/`, is still accepted. No W3C test needs it rejected.
- `[\d-x]` was accepted on purpose by a test here. Appendix F allows a `-` only first or last in a class, and the W3C suite agrees
  for `[a-c-1-4]`, so it is rejected now.
- Not done: `<xs:pattern value=""/>` is correct, but `facetParser.ts` ignores it, so every value is accepted. That was so before.

Release as `feat!:`. Rejected now: patterns that cannot be run, such as `[a` or a `\p{Is...}` with a block that XSD 1.0 does not
name (these gave `PATTERN_MISMATCH` on every value), and patterns that only JavaScript allows. Those are `(?:a)`, lookaheads, `a+?`,
`\b`, `\1`, `\u0061`, `\p{Letter}`, `[]`, an unescaped `[` in a class, and an unescaped `-` in the middle of one, such as `[\w-.]`.
