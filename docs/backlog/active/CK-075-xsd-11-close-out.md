---
id: CK-075
title: Account for the last XSD 1.1 tests and state the support
area: docs
priority: P3
status: todo
depends_on: [CK-060, CK-061, CK-062, CK-063, CK-064, CK-065, CK-066, CK-067, CK-068, CK-069, CK-070, CK-071, CK-072, CK-073]
required_context: [docs/research/xsd-11.md, docs/adr/ADR-028-xsd-11-support.md]
optional_context: [docs/xsd-support.md]
touches_harness: true
estimate: M
---

## Context

After CK-060 to CK-073 some W3C tests for XSD 1.1 will still fail: a mistake in checkr, a test that needs two features, or a test that cannot pass. This brief sorts them and says in the documentation what users can
count on.

## Must Follow

- Only the owner approves an addition to `scripts/conformance/unreachable.json`. Propose each with a reason.
- A failure that is a mistake in checkr gets fixed here when it is small, and a brief of its own when it is not.

## Do Not

- Do not claim conformance to XSD 1.1: checkr does not compose schema documents (ADR-009).

## Deliver

- A reason for each test that still fails for 1.1.
- The README and `docs/xsd-support.md` say what 1.1 mode supports, what differs from 1.0, and which XPath is supported.
- A run of the benchmark in both modes on the same schemas, to show what 1.1 mode costs when a schema does not use it.
- `docs/type-system.md` and `docs/adding-an-xsd-feature.md` explain where a rule depends on the version.

## Acceptance Criteria

- The baseline for 1.1 is empty, or each test in it has a brief.
- The README no longer says that 1.1 support is incomplete, except for schemas in several documents.

## Out of Scope

- Several schema documents: CK-074.

## Risks

- Tests that pass for the wrong reason stay hidden: the suite only says valid or invalid.

## Dependencies

CK-060 to CK-073. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
