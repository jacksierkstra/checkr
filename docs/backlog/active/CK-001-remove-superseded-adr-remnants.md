---
id: CK-001
title: Remove remnants of superseded ADRs
area: xsd
priority: P2
status: todo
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
