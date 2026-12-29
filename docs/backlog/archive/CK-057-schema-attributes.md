---
id: CK-057
title: Let Schema answer questions about attributes
area: validator
priority: P3
status: done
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

- `Schema` gives an `AttributeDeclaration` (name, required, default, fixed value and simple type) for the attributes of a type and for the
  global ones (`globalAttribute`). It is made with the `TypeDefinition` and remembered. `isRequired` in `attributeUses.ts` is the one rule for
  `use="required"`.
- `definitions`, `simpleTypes` and `substitutions` are private. The questions that moved: `acceptsIn`, `isBlocked` and `matchedBy` for a
  content model with its substitution groups, `substituteType` for `xsi:type`, `isComplete` for a namespace, and `keyOf` for an `xs:keyref`.
- The brief missed a fifth file: `identityConstraints.ts` read `definitions` for the `refer` of an `xs:keyref`. Hence `keyOf`.
- `nameKey` moved from `assessment.ts` to `src/lib/xsd/utils/nodes.ts`, because `Schema` needs it too.
- What would surprise you: an absent attribute gets `fixed ?? default`, in that order. A reference with its own `fixed` keeps the `default` of the
  global attribute in `default`; its own `default` leaves `fixed` empty. `isComplete` has three answers: `undefined` means that the
  document may still name a schema for the namespace.
- Benchmark: no effect that can be measured, 8.5 to 9.0 ms before and 8.4 to 9.1 ms after (5 runs each). With 4000 children in an `xs:choice` of 40 elements, a one-off
  measurement gave a median of 35 ms, against 39 to 41 ms before. The W3C results are the same: 38058 of 38098.
- Left out: the validator still reads the nodes of identity constraints and particles (see Out of Scope).
