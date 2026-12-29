---
id: CK-055
title: Decide in one place what is not loaded
area: validator
priority: P2
status: todo
depends_on: []
required_context: [docs/type-system.md]
optional_context: [docs/adr/ADR-009-deferred-xsd-features.md]
estimate: M
---

## Context

When a name is not found, it is a mistake or its schema is not loaded (ADR-009). Four places decide which, and they disagree:

- `knownNamespaces` (`src/lib/xsd/checks/names.ts`), also used by `notations.ts`: counts `xs:import`, `xs:include` and `xs:redefine`.
- `Schema.isImported`: counts `xs:import` only.
- `LocatedNamespaces.isKnown`: that, plus `xsi:schemaLocation`. The target namespace is always known.
- `actualType` (`src/lib/validator/xsiType.ts`) chooses between the last two. `checkKeyref` (`identityConstraints.ts`) has no rule.

So the schema checks accept a name that validation then reports. Measured on 2026-12-29, for a name that the schema does not declare:

| Name | With `xs:include`, target namespace | With `xs:import` of its namespace |
| --- | --- | --- |
| Type that the schema refers to | valid | valid |
| Child under a strict `xs:any` | `UNEXPECTED_ELEMENT` | valid |
| Attribute under a strict `xs:anyAttribute` | `ATTRIBUTE_INVALID` | valid |
| `xsi:type` | `TYPE_MISMATCH` | valid |
| Key in the `refer` of an `xs:keyref` | `REFERENCE_VIOLATION` | `REFERENCE_VIOLATION` |

`Definitions` trims `targetNamespace`; `checkNames` and `namespaceConstraintOf` do not. With `targetNamespace=" urn:a "` a reference to
a missing type `a:Nope` is accepted. The `namespace` of an `xs:import` is not trimmed either.

## Must Follow

- The owner decided on 2026-12-29: a name that an `xs:include` or `xs:redefine` may declare is treated like one from an `xs:import`.
- A document cannot switch off what the schema declares: `xsi:schemaLocation` only counts where the schema says nothing about an
  element, and never for the target namespace.

## Do Not

- Do not load a schema, or report an `xs:include`, `xs:redefine` or `xs:import` (ADR-009).
- Do not add a test to the W3C baseline or to `unreachable.json`. If a fix makes a test fail, stop and report which.

## Deliver

- One module under `src/lib/xsd/` that says whether an absent name can be declared in a schema that is not loaded. The schema checks and
  the validator use it. `LocatedNamespaces` keeps only what depends on the document.
- An `xs:keyref` to a key that is not loaded is not checked.
- `targetNamespace` and the `namespace` of an `xs:import` trimmed wherever they are read.
- Tests through `Checkr.validate`, and `docs/type-system.md` in line with the rule.

## Acceptance Criteria

- Every case in the table is valid, and also with `xs:redefine` in place of `xs:include`.
- Without an `xs:include`, `xs:redefine` or `xs:import`, the last four cases give the error of the table, and the first gives `SCHEMA_INVALID`.
- With an `xs:include`, an element, attribute or type that the schema does declare is still validated in full.
- An `xs:keyref` whose `refer` names a key in an imported namespace is not compared with a key of the schema that has the same local name.
- With `targetNamespace=" urn:a "`, a reference to a missing `a:Nope` gives `SCHEMA_INVALID`, and `##other` does not accept `urn:a`.
- An `xs:import` with `namespace=" urn:o "` counts for `urn:o`.
- No W3C test that passes today fails.

## Out of Scope

- A root element that the schema does not declare: it stays `UNEXPECTED_ELEMENT`.

## Risks

- With an `xs:include`, a typing mistake in a name under a strict wildcard or in an `xsi:type` is no longer found. Say so in the outcome.
- Trimming makes checkr reject schemas that it accepts today by mistake.

## Dependencies

None.

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome
