---
id: CK-016
title: Remove the baselined dead code
area: maintainability
priority: P3
status: todo
depends_on: []
required_context: [docs/maintainability.md]
optional_context: []
estimate: S
touches_harness: true
---

## Context

`scripts/maintainability/baseline.json` holds four dead-code findings from knip that predate the ratchet:

- `src/lib/xsd/resolvers/modules/index.ts`: a barrel file nothing imports.
- `src/lib/xsd/pipeline/parser.ts`: exports a second `XSDParser` interface. Every importer uses the
  identical one in `src/lib/xsd/parser.ts`.
- `src/lib/types/xml.ts`: exports the unused type `XMLElement`.
- `src/lib/validator/pipeline/steps/xsiType.ts`: exports `getXsiTypeValue`, used only inside that file.

## Must Follow

- `XSDPipelineParserImpl` implements the `XSDParser` from `src/lib/xsd/parser.ts`.

## Do Not

- Do not change behaviour.
- Do not remove `getXsiTypeValue` itself; `resolveXsiType` calls it.

## Deliver

- The barrel file, the duplicate interface and the `XMLElement` type deleted.
- `getXsiTypeValue` no longer exported.
- The baseline shrunk with `node scripts/maintainability/ratchet.mjs --shrink`.

## Acceptance Criteria

- `scripts/maintainability/baseline.json` has no `dead-code` entry for these four files.
- No test changes.

## Out of Scope

- The other findings in the baseline.

## Risks

- None beyond a missed importer, which `build` and `test` catch.

## Dependencies

None. Shrinks the maintainability baseline (hence `touches_harness`).

## Verification

- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
