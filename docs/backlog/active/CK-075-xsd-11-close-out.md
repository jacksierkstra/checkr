---
id: CK-075
title: Account for the last W3C tests and state the conformance
area: docs
priority: P3
status: todo
depends_on: [CK-060, CK-061, CK-062, CK-063, CK-064, CK-065, CK-066, CK-067, CK-068, CK-069, CK-070, CK-071, CK-072, CK-073, CK-076, CK-077, CK-078, CK-079]
required_context: [docs/research/xsd-11.md, docs/adr/ADR-028-xsd-11-support.md, docs/adr/ADR-036-schemas-from-the-caller.md]
optional_context: [docs/xsd-support.md]
touches_harness: true
estimate: M
---

## Context

The goal is full W3C conformance for XSD 1.0 and 1.1. After the briefs before this one some W3C tests will still fail: a mistake in checkr, a test that needs two features, or a test that cannot pass. This brief sorts them and says in the documentation what users can
count on.

## Must Follow

- Only the owner approves an addition to `scripts/conformance/unreachable.json`. Propose each with a reason.
- A failure that is a mistake in checkr gets fixed here when it is small, and a brief of its own when it is not.

## Do Not

- Do not claim more than the tests show. The claim names both versions, the W3C suite commit and the tests that cannot pass.

## Deliver

- A reason for each test that still fails, for 1.0 and 1.1.
- A reason for each test that the runner still skips, such as the 55 without a schema document and those without one expected result. What can run, runs.
- The requirements for a processor in Structures 1.1, 2.4 and 5, and the choices of its appendix E that a processor must document, next to what checkr does.
- The README and `docs/xsd-support.md` say what 1.1 mode supports, what differs from 1.0, and which XPath is supported.
- A run of the benchmark in both modes on the same schemas, to show what 1.1 mode costs when a schema does not use it.
- `docs/type-system.md` and `docs/adding-an-xsd-feature.md` explain where a rule depends on the version.

## Acceptance Criteria

- Both baselines are empty, or each test in them has a brief.
- The README states the conformance for each version, with the number of tests that pass.

## Out of Scope

- XML 1.1 and types of the implementation's own, which the specification leaves optional.

## Risks

- Tests that pass for the wrong reason stay hidden: the suite only says valid or invalid.

## Dependencies

CK-060 to CK-073 and CK-076 to CK-079. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
