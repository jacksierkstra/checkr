---
id: CK-062
title: Apply the pattern dialect of XSD 1.1
area: xsd
priority: P3
status: done
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md]
optional_context: [docs/type-system.md]
touches_harness: true
estimate: S
---

## Context

50 W3C tests with patterns fail for XSD 1.1. In 30 of them the schema has a class such as `[a-c-1-4x-z-7-9]*` or `[^a-d-b-c]`: a `-` between ranges, which 1.1 reads
as itself and checkr rejects. Two use a block name that does not exist, `\p{IsaA0-a9}`. The other 18 expect the characters of an older Unicode version and
are in `scripts/conformance/unreachable.json`.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The grammar is that of Datatypes 1.1, appendix G. It stays in `src/lib/xsd/utils/xsdPattern.ts`.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- The grammar for character classes of 1.1 in 1.1 mode.
- A block name that is not known matches every character in 1.1 mode, as Datatypes 1.1 advises. Check the text before relying on it, and `reK88` for the expected result.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/type-system.md` says where the dialects differ.

## Acceptance Criteria

- `reF20` to `reF23`, `reG26` to `reG33`, `reH19` to `reH21`, `reK88` and `simple045` pass for 1.1.
- `[a-c-1-4]` is rejected in 1.0 mode.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Another Unicode version than that of the JavaScript engine.

## Risks

- A block name with a typing mistake is no longer an error in 1.1 mode. If checkr keeps reporting it, record that as a decision of the owner.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

`patternToRegExp` (`src/lib/xsd/utils/xsdPattern.ts`) takes the version of XSD, and keeps the compiled patterns of each version apart. In 1.1 mode a `-` in a class
is a plain character wherever it does not begin or end a range, and both `\p{IsX}` and `\P{IsX}` match every character when the block X is not known. 1.0 mode is unchanged.

- W3C: 35 tests for XSD 1.1 are fixed, all that the acceptance criteria name, and `baseline-1.1.json` went from 590 to 555 tests. XSD 1.0 has the same results.
- The JavaScript in `dist` grows by 0.4%, from 304,558 to 305,636 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change.

**An unknown block name is not reported in 1.1 mode.** The text is stronger than the brief says: Datatypes 1.1, G.4.2.4, gives such a name the meaning "every character", and
allows an error only when the user asks for one. It also says that a processor should warn. checkr has no warnings, so a typing mistake in a block name goes unnoticed.

**Left out:**

- Block names that are newer than XSD 1.0. `src/lib/xsd/utils/unicodeBlocks.ts` has only those of 1.0, so in 1.1 mode `\p{IsGreekandCoptic}` matches every character. The
  specification asks for the blocks of a later Unicode version, and JavaScript cannot give them: that needs a larger table, and so a brief.
- `matches` and `tokenize` in XPath keep the grammar of 1.0, because Functions and Operators for XPath 2.0 refers to that one.

**Surprises:** `[a--]` and `[+--]` are wrong in both versions, but `[a-c--]` is correct in 1.1: after a range the first `-` starts a new part. `[\w-.]` is correct in 1.1 as well.
