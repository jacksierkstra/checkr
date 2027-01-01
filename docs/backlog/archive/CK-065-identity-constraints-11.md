---
id: CK-065
title: Apply identity constraints by XSD 1.1
area: validator
priority: P2
status: done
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

XSD 1.1 mode has all that Deliver lists. `Definitions.constraintsOf` gives the constraints of an element with each `ref` replaced by what it refers to. The validator and the
comparison of restrictions both use it, and the validator needed no change for `ref`.

- W3C: 49 tests for XSD 1.1 are fixed, and `baseline-1.1.json` went from 341 to 292 tests. `identityConstraint.testSet` and `wild101` to `wild104` pass. XSD 1.0 has the same results.
- The JavaScript in `dist` grows by 0.9%, from 321,531 to 324,565 characters without source maps.
- The benchmark, which runs in 1.0 mode, shows no clear change.

What would surprise you:

- `Definitions.xpathNamespaceOf` was there already, from the assertions. Selectors and fields now use it too.
- A restriction must have at least the constraints of its base (Structures 1.1, 3.4.6.4, clause 4.3), and may add others. So 1.1 mode rejects a restriction that leaves them out, which 1.0 mode
  accepts. CK-069 has this condition in its list, and can keep `keepsConstraints`.
- Attributes that an `xs:anyAttribute` skips are left out as well. A key with such a field gives `MISSING_REQUIRED_ELEMENT`; 1.0 mode gives `TYPE_MISMATCH`.
- Only what has `processContents="skip"` is left out. An element that is not checked for another reason, such as a type that is not loaded, still counts.
- A `ref` to a constraint that only a schema that is not loaded may declare is not checked.
- `idZ011` in `IdentityConstraint_w3c.xml` still fails: it is about a fixed value on an `xs:ID`, not about identity constraints.
- Two tests that expected `xpathDefaultNamespace` on a selector to be unsupported in 1.1 mode are replaced. No test of 1.0 mode changed what it expects.
