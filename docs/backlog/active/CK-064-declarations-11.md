---
id: CK-064
title: Add the declarations of XSD 1.1 for attributes and elements
area: xsd
priority: P2
status: todo
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md, docs/type-system.md, docs/adding-an-xsd-feature.md]
optional_context: []
touches_harness: true
estimate: M
---

## Context

Small additions to declarations that together fail 49 W3C tests with a label of their own (default attributes 22, local `targetNamespace` 17, several heads 10) and about 13 under "other" in the
research note.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- New attributes go in the table of `src/lib/xsd/checks/shapes.ts`, for 1.1 only.
- `AttributeUses`, `Substitutions` and `Definitions.namespaceOf` answer the questions. The validator needs no change for these.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- `defaultAttributes` on `xs:schema`, and `defaultAttributesApply` on `xs:complexType`.
- `targetNamespace` on a local `xs:element` or `xs:attribute`, with its conditions: a `name`, no `form`, and only in a restriction when it differs from that of the schema.
- Several names in `substitutionGroup`. The type must fit every head; a circular group stays an error.
- Attribute groups that contain themselves: each group in the circle has the attributes of all of them.
- `use="prohibited"` with `fixed` is an error. `ref="xsi:type"` and the other `xsi:` attributes can be used and required.
- `mixed` on an `xs:complexType` and its `xs:complexContent` may not differ.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `defaultAttributesApply.testSet`, `TargetNS.testSet`, `targetNamespace.testSet`, `Subsgroup.testSet` and `substitutionGroup.testSet` pass for 1.1.
- `attgC010`, `attP029` and `complex009` pass for 1.1.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- `inheritable`: CK-073.
- `xpathDefaultNamespace`: CK-065.

## Risks

- `checkCycles` protects code that would not end on a circular attribute group. Each reader of attribute groups must handle the circle first.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
