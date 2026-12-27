---
id: CK-009
title: Run checkr against the W3C XSD test suite
area: harness
priority: P2
status: done
depends_on: []
required_context: [scripts/maintainability/ratchet.mjs]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
touches_harness: true
---

## Context

Only our own unit tests backed the claim of XSD 1.0 support. The W3C suite (github.com/w3c/xsdtests) is an
independent measure, but ships no driver.

## Must Follow

- Known failures are committed, and that list may only shrink.
- A test that expects an invalid schema to be rejected counts as a failure when checkr accepts it.
- Test the built `dist/`, on the Node.js path.

## Do Not

- Do not commit the suite: it is W3C-licensed and holds 42,000 files.
- Do not fix validation bugs here.

## Deliver

- `scripts/conformance/`: runner, baseline and tests, with check, `--report`, `--shrink`, `--init` and `--filter`.
- `npm run conformance`, an explicit `conformance` target and a CI job.
- The findings in `docs/research/`, and a brief for each cause.

## Acceptance Criteria

- A run without the suite downloads it; the next run does not.
- A newly failing test, a fixed test still listed, and a changed number of tests each fail the check.
- `--shrink` never adds a test.
- Every skipped test is counted under a reason.

## Out of Scope

- XSD 1.1, schemas spread over several documents, and a second run under jsdom.

## Risks

- Results may differ between Node.js versions.

## Dependencies

None.

## Verification

- `node --test scripts/conformance/run.test.mjs`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

Delivered as described. The first baseline holds 11,403 failures out of 38,098 tests (70.1% pass), written with the
owner's approval. Node.js 18, 20 and 26 give the same result; CI runs it on 22. Findings are in
`docs/research/w3c-conformance.md` and became CK-010 to CK-014.
