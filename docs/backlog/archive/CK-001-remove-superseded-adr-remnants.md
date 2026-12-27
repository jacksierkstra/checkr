---
id: CK-001
title: Remove remnants of superseded ADRs
area: xsd
priority: P2
status: done
depends_on: []
required_context: [docs/adr/ADR-017-native-domparser.md, src/lib/xsd/pipeline/steps/list.ts]
optional_context: []
estimate: S
touches_harness: true
---

## Context

ADR-007 (dual namespace lookup) is superseded by ADR-017, which says the pattern is "removed in full".
`src/lib/xsd/pipeline/steps/list.ts` still falls back to `getElementsByTagName("xs:simpleType")` and
`getElementsByTagName("xs:list")`.

The other superseded ADRs are ADR-002, ADR-005, ADR-011, ADR-012, ADR-013, ADR-014, ADR-015 and ADR-016. A quick
search while installing the harness found one more candidate: `ts-node` in `package.json`, which nothing
else in the repo names. This brief confirms the rest.

## Must Follow

- `@xmldom/xmldom` stays: ADR-017 keeps it as the Node.js fallback, so it is not a remnant of ADR-002.

## Do Not

- Do not edit the ADRs.

## Deliver

- `src/lib/xsd/pipeline/steps/list.ts` queries by namespace only.
- A short result per superseded ADR in Decision/Outcome: remnants removed, or none found.

## Acceptance Criteria

- No prefix-based (`xs:`) DOM lookup remains in non-test code under `src/lib/`.
- Every ADR listed in Context has a recorded result.
- `ts-node` is removed, or the reason to keep it is recorded.

## Out of Scope

- `getElementsByTagName("parsererror")` in `src/lib/xml/parser.ts`: a parser error marker, not an XSD lookup.

## Risks

- A test may build an XSD fragment without a namespace and pass only through the fallback. Fix that test's input.

## Dependencies

None.

## Verification

- `npx vitest run src/lib/xsd/pipeline/steps/list.test.ts`
- `node scripts/agent-check.mjs lint build test`

## Decision/Outcome

`ParseListStep` finds `simpleType` and `list` by the XSD namespace only. A schema that binds `xs:` to another
URI no longer yields a list type. No existing test relied on the fallback.

Result per superseded ADR:

| ADR | Result |
| --- | --- |
| ADR-002 | None found. `@xmldom/xmldom` is imported only by `src/lib/xml/parser.ts`, as ADR-017 allows. |
| ADR-005 | None found. `validate()` catches only the two parser calls, and no step logs. |
| ADR-007 | Removed: both `xs:` fallbacks in `list.ts`, the last ones under `src/lib/`. |
| ADR-011 | Removed: two `async` test callbacks in `src/lib/xml/parser.test.ts` that awaited nothing. |
| ADR-012 | None in library code. Found in tests and kept, see below. |
| ADR-013 | None found. `src/index.ts` exports what ADR-021 lists. |
| ADR-014 | None found. No `require` condition and no CJS output. |
| ADR-015 | None in the toolchain. Found in CI and kept, see below. |
| ADR-016 | None found. The tag-driven `npm-publish.yml` is gone. |

`ts-node` is removed; the build (`tspc`) and the benchmark (`tsx`) do not need it. The dependency inventory and
the maintainability baseline each lost its entry through their own `--update` and `--shrink`.

Left out, each needs its own brief:

- **ADR-012:** 11 test files still assert on `error.message`. Several of those assertions tell apart checks that
  share one code (minimum and maximum length, for example), so replacing them takes a choice per test.
- **ADR-015:** ADR-023 wants `npm run lint` and `npm run format:check` in CI. `.github/workflows/ci.yml` runs
  neither, and root `AGENTS.md` describes it that way. The owner has to pick a side.

**Surprise:** the remaining `startsWith("xs:")` checks in `src/lib/` compare type names, not DOM nodes. They are
not ADR-007 remnants, but they do assume the author's prefix is `xs`.
