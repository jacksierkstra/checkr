---
id: CK-065
title: Apply identity constraints by XSD 1.1
area: validator
priority: P2
status: todo
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md, docs/type-system.md]
optional_context: []
touches_harness: true
estimate: M
---

## Context

XSD 1.1 lets an identity constraint refer to another one, so that a restriction can repeat a local element with its constraints. 39 W3C tests fail on `ref` and on `xpathDefaultNamespace`, and
at least 10 under "wildcards" because skipped nodes count: `wild101` to `wild104` (Structures 1.1, 3.11.4).

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.
- Do not use the XPath engine of CK-070 here: selectors and fields keep their own small subset (ADR-029).

## Deliver

- `ref` on `xs:key`, `xs:unique` and `xs:keyref`, instead of `name`, to a constraint of the same kind.
- `xpathDefaultNamespace` on `xs:schema`, `xs:selector` and `xs:field`, with `##defaultNamespace`, `##targetNamespace` and `##local`. One function finds it; CK-070 uses that too.
- Nodes that a wildcard skips are left out of what a selector and a field select.
- In a restriction, a local element may have the constraints that the element of its base has.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `identityConstraint.testSet`, and `wild101` to `wild104`, pass for 1.1.
- A key on an element that a wildcard skips does not report `MISSING_REQUIRED_ELEMENT` in 1.1 mode.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- XPath in assertions and alternatives.

## Risks

- Two elements with one constraint by `ref` share its name. `keyOf` finds keys by name, and a keyref must see the values of both.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
