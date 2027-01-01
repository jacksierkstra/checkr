---
id: CK-074
title: Decide whether callers can pass several schema documents
area: docs
priority: P3
status: done
depends_on: []
required_context: [docs/adr/ADR-009-deferred-xsd-features.md, docs/adr/ADR-028-xsd-11-support.md, docs/research/xsd-11.md]
optional_context: [docs/adr/ADR-021-narrow-public-api.md]
estimate: S
---

## Context

checkr validates against one schema document. `xs:import`, `xs:include`, `xs:redefine` and `xs:override` are recognised but not loaded (ADR-009), without a message. That keeps 1,522 W3C tests out of reach
that apply to XSD 1.1, most of which apply to 1.0 too, and it is why checkr cannot claim full conformance to either version. Many published schemas are split over files.

ADR-009 refuses to load documents because of files, networks and origins. A caller who passes in the text of each document avoids those reasons. That option was never written down.

## Must Follow

- The owner decides. This brief ends in an ADR, not in code.
- ADR-009 stays in force until the owner accepts another ADR.

## Do Not

- Do not implement any of it.
- Do not consider loading by checkr itself, from disk or network, as more than a rejected option.

## Deliver

- A proposed ADR that compares at least: no change; no change, but a message when a schema names a document that is not loaded; and documents passed in by the caller, by location or namespace.
- For each: the public API (ADR-021), what `notLoaded.ts` and the known limitations become, how `Definitions` holds several target namespaces, and which W3C tests it brings within reach.
- What `xs:redefine` and `xs:override` cost on top of `xs:import` and `xs:include`, so that they can be decided apart.
- After the decision, a brief for each piece of work, or a line in ADR-009 that says it was looked at again.

## Acceptance Criteria

- The ADR is accepted or rejected by the owner.
- The numbers of W3C tests are measured for each option, not estimated.

## Out of Scope

- Implementation.

## Risks

- An API for several documents is hard to change later. It should also fit the reuse of a parsed schema (CK-059).

## Dependencies

None.

## Verification

- `node scripts/agent-check.mjs auto`

## Decision/Outcome

The owner chose on 2026-12-31 to support schemas in several documents, with the goal of full W3C conformance: ADR-036. The caller supplies them through a function,
`resolveSchema`. With that option a missing `xs:include`, `xs:redefine` or `xs:override` is an error; without it nothing changes.

The work is split into CK-076 to CK-079. `xs:redefine` and `xs:override` are apart, because they change declarations instead of adding them.

What would surprise you: most of these W3C tests already give the right verdict from the first document alone. Only 124 of 1,308 are wrong for XSD 1.0, and 274 of 1,522 for
XSD 1.1. The 1,522 in the context above are therefore not failures.
