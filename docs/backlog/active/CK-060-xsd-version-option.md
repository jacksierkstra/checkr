---
id: CK-060
title: Add the xsdVersion option and measure XSD 1.1
area: core
priority: P1
status: todo
depends_on: []
required_context: [docs/adr/ADR-028-xsd-11-support.md, docs/adr/ADR-021-narrow-public-api.md, docs/research/xsd-11.md]
optional_context: [docs/type-system.md]
touches_harness: true
estimate: M
---

## Context

ADR-028: the caller chooses XSD 1.1 with `new Checkr({ xsdVersion: "1.1" })`. This brief adds the option and the way to measure it. The features come after it.

`removeExcludedNodes` in `src/lib/xsd/utils/conditionalInclusion.ts` has the version 1.0 as a constant. The W3C runner only runs the tests for 1.0:
`appliesToXsd10` and `expectedValidity` in `scripts/conformance/suite.mjs` skip the rest.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The version is decided once, in `Checkr`, and passed on. Nothing at module level depends on it.
- The option is typed in the constructor. `src/index.ts` keeps its exports (ADR-021).
- Only the owner creates the new baseline, with `--init`. Stop before that step, and report the numbers per kind of failure and per test set.

## Do Not

- Do not detect the version from the schema (ADR-028).
- Do not add a 1.1 feature besides the `vc:` rules.

## Deliver

- The option, passed to `XSDParserImpl` and from there to the checks and `Schema`. Another value than `"1.0"` or `"1.1"` throws, because it is a programmer error (ADR-018).
- The `vc:` rules in 1.1 mode (Structures 1.1, 4.2.2): version 1.1, and an `xs:schema` that is excluded itself counts as empty. A `vc:` attribute with a wrong value is `SCHEMA_INVALID`: `vc902`, `vc904` and `vc905` have examples.
- `vc:typeAvailable` and `vc:facetAvailable` only know what this version supports. Each later brief adds its types and facets to that list.
- The W3C runner runs both versions, each with its own baseline and count. A test in `scripts/conformance/unreachable.json` says for which version it holds; the 25 that fail in 1.1 too are listed for both.
- CI, the published results and `scripts/conformance/run.test.mjs` cover both versions.
- In 1.0 mode, the error for an element or attribute that only 1.1 has names the option.
- The README and `docs/xsd-support.md` show the option, and say that support for 1.1 is not complete.

## Acceptance Criteria

- `new Checkr()` and `new Checkr({ xsdVersion: "1.0" })` give the same results.
- `npm run conformance` reports both versions, and fails on a new failure in either.
- The number of failing tests for 1.1 is close to the 1,264 of the research note, or the outcome explains the difference.
- `scripts/guardrails/public-api.json` is unchanged.

## Out of Scope

- Every other feature of XSD 1.1: CK-061 to CK-073.

## Risks

- The 1.1 run about doubles the time of the W3C check. Report it.
- Many tests with an invalid 1.1 schema pass now, because every 1.1 schema is rejected. Later briefs can turn them into failures: that shows up as a new failure, and has to be fixed in that brief.

## Dependencies

None. CK-059 changes `Checkr` as well; the two can be done in either order. Creates and changes harness files (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs harness-tests`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
