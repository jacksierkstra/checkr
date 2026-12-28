---
id: CK-013
title: Decide whether checkr validates schemas
area: docs
priority: P2
status: done
depends_on: []
required_context: [docs/adr/README.md, docs/adr/ADR-018-throw-on-programmer-errors.md]
optional_context: [docs/research/w3c-conformance.md]
estimate: M
---

## Context

Checkr accepts almost any well-formed schema: an unknown base type, two types with the same name and an
`xs:element` without a name all pass. 3,136 W3C tests expect such a schema to be rejected, the largest single
kind of failure after wrongly accepted documents. No document says whether checkr should do this.

## Must Follow

- The owner decides; this brief ends in an ADR, not in code.

## Do Not

- Do not start on schema checks before the ADR is accepted.

## Deliver

- A proposed ADR that compares at least: no schema validation (and say so), checks for the mistakes users make most
  (unknown references, duplicate names, wrong attributes), and full schema validity.
- For each: which W3C tests it would fix, its cost in code size and speed, and how errors are reported.
- After the decision, a brief per piece of work.

## Acceptance Criteria

- The ADR is accepted or rejected by the owner.
- If the answer is no, the README says so and those tests move out of the pass rate, with the owner's approval.

## Out of Scope

- Implementation.

## Risks

- Rejecting schemas that work today breaks users. That may need a major version or an option.

## Dependencies

None.

## Verification

- `node scripts/agent-check.mjs auto`

## Decision/Outcome

The owner chose full schema validity: ADR-034, accepted on 2026-12-28. Checks on common mistakes only would have fixed about
936 of the 3,133 W3C tests with an invalid schema that checkr accepts. That number comes from a throwaway prototype.

The work is split into CK-042 to CK-049. CK-042 comes first, because it adds the error code that the others use.
