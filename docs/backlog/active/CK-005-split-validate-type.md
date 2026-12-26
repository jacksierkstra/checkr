---
id: CK-005
title: Split validateType into focused functions
area: validator
priority: P2
status: todo
depends_on: [CK-004]
required_context: [src/lib/validator/pipeline/steps/type.ts, docs/maintainability.md]
optional_context: []
estimate: M
touches_harness: true
---

## Context

`validateType` in `src/lib/validator/pipeline/steps/type.ts` is one 548-line function with cognitive
complexity 141 (limits: 60 and 15), in a 622-line file (limit 400). It is the worst entry in the
maintainability baseline. It handles `xsi:nil`, lists, unions, enumeration, pattern, length and the
built-in types in sequence.

CK-004 goes first: it replaces the built-in type `switch`, most of the function. Splitting that `switch`
now would restructure code that is about to be deleted.

## Must Follow

- A pure refactor: same errors, same codes, same order.
- Keep the early returns: nil, list and union each end validation.
- `validateType` stays the only registered step and keeps its import path.

## Do Not

- Do not split by size into `typeHelpers.ts` or similar. Split by responsibility.
- Do not change existing test expectations.

## Deliver

- `validateType` only normalises whitespace and dispatches.
- Separate functions for nil, list, union and scalar facets (enumeration, pattern, length, numeric, digits).
- List and union members are checked by value, without the fake DOM nodes (`__token__`, `__union__`).

## Acceptance Criteria

- No entry for `type.ts` remains in `scripts/maintainability/baseline.json`, and no new entry is added.
- No `createElement` call remains in `type.ts`.
- The existing tests pass without edits.

## Out of Scope

- Sharing facet checks with `validateAttrFacets` in `src/lib/validator/pipeline/steps/attributes.ts`: error codes and fields differ.

## Risks

- Behaviour that differs by path and must survive: an invalid regex in `pattern` gives `PATTERN_MISMATCH` for
  a plain element but throws for a list.
- Members re-enter `validateType` today, so nested whitespace handling can change once the fake nodes go.

## Dependencies

CK-004. Fixes baseline findings, so it needs `--shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator`
- `node scripts/maintainability/ratchet.mjs`
- `node scripts/agent-check.mjs lint build test`

## Decision/Outcome
