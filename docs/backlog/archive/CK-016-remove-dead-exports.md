---
id: CK-016
title: Remove the baselined dead code
area: maintainability
priority: P3
status: done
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

Deleted the barrel file `src/lib/xsd/resolvers/modules/index.ts`, the duplicate `XSDParser` interface in
`src/lib/xsd/pipeline/parser.ts` and the `XMLElement` type. `XSDPipelineParserImpl` now implements the
`XSDParser` from `src/lib/xsd/parser.ts`. `getXsiTypeValue` is private to `xsiType.ts`. `--shrink` dropped
exactly these four entries from the baseline (63 to 59 keys).

Behaviour and tests are unchanged. The baseline has no `dead-code` entries left, so any new one fails
`maintainability`. Resolver modules are imported by their own path; there is no barrel.
