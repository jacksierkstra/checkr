---
id: CK-059
title: Reuse the parsed schema between calls
area: core
priority: P2
status: todo
depends_on: []
required_context: [docs/adr/ADR-021-narrow-public-api.md, docs/adr/ADR-035-one-schema-model.md]
optional_context: [docs/type-system.md]
touches_harness: true
estimate: S
---

## Context

`Checkr.validate(xml, xsd)` parses and checks the schema on every call, also when it is the same text as the time before. For a small document
that is nearly all of the time. A trial on 2026-12-29 (Node.js 26) gave the validator a schema that was already parsed. The results were the
same for a valid and an invalid document, also in turn:

| Schema, with a document of 2 to 3 KB | Now | Reused |
| --- | --- | --- |
| camt.053 (104 KB) | 17.3 ms | 0.65 ms |
| pain.001 (54 KB) | 8.6 ms | 0.38 ms |
| Maven POM (127 KB) | 10.3 ms | 0.40 ms |
| GPX (26 KB) | 3.1 ms | 0.48 ms |

Checking a stream of messages against one schema is a main use case in the README. What a `Schema` remembers is keyed by parts of the schema, not by
nodes of a document, and only `XSDParserImpl.parse` changes the schema's DOM. So it can outlive a call.

Decision to record: a `Checkr` remembers the last schema that it parsed, by its text. The alternatives are a new method that returns a compiled
schema, which grows the public API and helps only callers who change their code, and remembering several schemas, which needs a limit and a
rule for what to drop.

## Must Follow

- The memory belongs to the `Checkr` instance, so it goes when the instance goes. Nothing at module level.
- At most one schema is remembered. Another text takes its place.
- Only a schema without mistakes is remembered. One with mistakes is parsed again, so that callers never share a list of errors.
- The three responsibilities stay apart: the validator does not know whether the schema was remembered.

## Do Not

- Do not change the public API, what is valid, or which errors a document gets.
- Do not remember documents or results.

## Deliver

- The reuse, behind the `XSDParser` interface.
- An ADR for the decision above, with its cost: an instance keeps its last schema in memory. The trial suggests a few MB for these schemas; measure it.
- Tests for: the same schema twice, two schemas in turn, a schema with mistakes between two calls with a good one, and a document whose `xsi:type`,
  defaults or identity constraints must not affect the next.
- The benchmark keeps showing what a schema costs. It uses one `Checkr` for all calls, so its "schema only" workloads would measure only the reuse.
  They get a new `Checkr` for every call; the others keep sharing one.
- The README says to keep a `Checkr` for several documents, because a new one starts without a schema.

## Acceptance Criteria

- A second call with the same schema text does not parse it, and a call with another text does.
- `src/index.ts` and `scripts/guardrails/public-api.json` are unchanged.
- The existing tests pass unchanged, and the W3C results are the same as before.
- Against the commit before it, the four "small" workloads of the benchmark take at most a quarter of the time, and the "schema only" ones have no
  clear change.
- The outcome has the results of the benchmark and the memory that a remembered schema takes.

## Out of Scope

- Remembering more than one schema, or sharing one between instances.
- A public method to compile a schema.
- Making the parsing of a schema itself faster.

## Risks

- A later change can make a `Schema` keep something of a document. That would leak memory or change the next result, so the tests go through
  `Checkr.validate` with several documents in a row.
- CK-076 adds schema documents that the caller supplies (ADR-036). When that is done first, the text of the main schema no longer says enough to
  reuse it.
- Someone who makes a new `Checkr` for every call gains nothing. The README is the remedy.

## Dependencies

None. CK-058 made the benchmark that measures the effect.

## Verification

- `npx vitest run src/lib`
- `node --test scripts/benchmark/run.test.mjs`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
