---
id: CK-042
title: Reject a schema with missing references or duplicate names
area: xsd
priority: P1
status: todo
depends_on: []
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/pipeline/parser.ts, src/lib/validator/validator.ts, src/lib/types/validation.ts, scripts/conformance/run.mjs]
optional_context: []
estimate: M
touches_harness: true
---

## Context

The first step of ADR-034. It also adds the way to report a schema mistake, which the other steps use. Today `type="xs:integr"`,
an unknown `base` and a `ref` to a missing element turn the check off, and the document is valid. Decision: ADR-034.

## Must Follow

- `judge` in `scripts/conformance/run.mjs` only counts `PARSE_ERROR` as a rejected schema. It must count `SCHEMA_INVALID` too.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- The code `SCHEMA_INVALID`, with every mistake that is found, not only the first.
- An error for a reference to a type, element, attribute, group, attribute group or key that does not exist, in the target
  namespace, no namespace or the XSD namespace.
- An error for two global declarations of one kind with the same name, and for two identity constraints with the same name.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `type="xs:integr"` gives `SCHEMA_INVALID`, and the message has the name.
- A reference into a namespace that would need an `xs:import` is not an error.
- No W3C test that passes today fails, other than those under Risks.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- ADR-034 expects at most five W3C tests to newly fail (`saxonMeta/Missing.testSet` and `vc014`). The owner approved
  adding these to `scripts/conformance/baseline.json` on 2026-12-28, when a missing reference is the cause: `missing001.xsd`
  (in `missing001` and `missing002`), `missing003.xsd`, `missing006.xsd` and `vc014.xsd`. Add them by hand, because
  `--shrink` only removes. Stop and ask for any other test.

## Dependencies

None. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
