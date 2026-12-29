---
id: CK-057
title: Let Schema answer questions about attributes
area: validator
priority: P3
status: todo
depends_on: [CK-055, CK-056]
required_context: [docs/type-system.md, docs/adr/ADR-035-one-schema-model.md]
optional_context: []
estimate: M
---

## Context

`Schema` turns an `xs:element` into an `ElementDeclaration`, but gives attributes as `xs:attribute` nodes. So `AttributeValidator`
(`src/lib/validator/attributes.ts`) reads the syntax of the schema itself:

- whether `use` is `required`, which `isRequired` in `attributeUses.ts` does too;
- which value an absent attribute gets: its own `default`, then the fixed value, then the `default` of the declaration that it refers to;
- the simple type, through `Definitions` and `SimpleTypes`.

For this and for substitution groups, `Schema` has `definitions`, `simpleTypes` and `substitutions` as public fields. On 2026-12-29 the
validator used them on 8 lines in 4 files: `attributes.ts`, `documentValidator.ts`, `xsiType.ts` and `locatedNamespaces.ts`.

## Must Follow

- What `Schema` gives for an attribute is worked out when it is asked for and remembered, like `ElementDeclaration`. It is no second
  model (ADR-035).
- The schema checks keep working with the nodes: they need them to report a mistake.

## Do Not

- Do not change what is valid, or which errors a document gets.
- Do not add methods to `Schema` that only pass a call on to one of the three fields. Move the question that the validator has.

## Deliver

- Attributes from `Schema` with their name, whether they are required, their default and fixed value, and their simple type. This holds for those
  of a type and for the global ones that an `xs:anyAttribute` finds.
- `definitions`, `simpleTypes` and `substitutions` private in `Schema`, with the questions of the validator about substitution groups and
  `xsi:type` answered by the model.
- `docs/type-system.md` and `docs/adding-an-xsd-feature.md` in line with it. The latter says that `SimpleTypes` is in `simpleType.ts`; it is
  in `facets.ts`.

## Acceptance Criteria

- `Schema` has no public field.
- `src/lib/validator/attributes.ts` reads no attribute of a schema node, and does not import `fixedValues.ts`.
- The rule for `use="required"` is in one place.
- The existing tests that go through `Checkr.validate` pass unchanged.
- The W3C results are the same as before.
- The outcome has the effect on the benchmark.

## Out of Scope

- Moving the model out of `src/lib/xsd/checks/`.
- The identity constraint nodes in `ElementDeclaration`.

## Risks

- `Schema` can become a list of forwarding methods. If a question does not fit without one, stop and report it.

## Dependencies

CK-055 and CK-056 change the same files, and take away two of the reasons to reach into `Definitions`.

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome
