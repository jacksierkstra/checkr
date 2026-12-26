---
id: CK-003
title: Install the maintainability ratchet
area: harness
priority: P2
status: done
depends_on: []
required_context: []
optional_context: []
estimate: S
touches_harness: true
---

## Context

Agent-written code grows in complexity, copies and dead code unless a check fails on it.

## Must Follow

- Existing findings go into a baseline that may only shrink.

## Do Not

- Do not refactor library code in this change.

## Deliver

- `scripts/maintainability/` with its config and baseline, and the `maintainability` check in agent-check.

## Acceptance Criteria

- The ratchet passes on the current code and fails on a new violation of each signal.

## Out of Scope

- Fixing the baselined findings.

## Risks

- `knip` needs Node 20.19 or newer. It runs locally only, not in CI.

## Dependencies

None.

## Verification

- `node scripts/maintainability/ratchet.mjs`
- `node scripts/agent-check.mjs full`

## Decision/Outcome

The owner approved four dev dependencies on 2026-12-26: `eslint-plugin-sonarjs`, `knip`, `jscpd` and
`dependency-cruiser` 17 (18 drops Node 20, which CI and the release job use). Default limits. Test files
count towards duplication by owner decision, so its total starts above the 5% limit and is baselined.
