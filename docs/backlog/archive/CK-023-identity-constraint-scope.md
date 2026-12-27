---
id: CK-023
title: Apply identity constraints on local elements and from descendants
area: validator
priority: P1
status: done
depends_on: [CK-022]
required_context: [src/lib/validator/pipeline/steps/identityConstraints.ts, src/lib/xsd/pipeline/steps/identityConstraints.ts, src/lib/xsd/pipeline/steps/nestedElement.ts]
optional_context: [docs/backlog/archive/CK-010-identity-constraints-in-node.md, docs/backlog/archive/CK-008-nested-element-inline-complex-type.md]
estimate: M
touches_harness: true
---

## Context

Two gaps in where identity constraints apply, both measured through `Checkr.validate` on 2026-12-27:

- **Local elements:** `ParseIdentityConstraintsStep` runs only for global elements. An `xs:unique` declared on a nested
  `xs:element` is ignored, so two equal values are accepted. Invalid documents pass.
- **Descendants:** a keyref only sees keys declared on the same element. With the key on a child element `g` and the
  keyref on the root, a correct reference gives a `REFERENCE_VIOLATION`. Valid documents are rejected.

## Must Follow

- XSD 1.0 Structures, 3.11.4 and 3.11.5: a keyref sees the keys of its own element and those passed up from descendants.
  When two children pass up the same value for different nodes, that value is left out.

## Do Not

- Do not write a second parser for identity constraints; nested elements use `ParseIdentityConstraintsStep`.

## Deliver

- Constraints on nested elements parsed, in a sequence, a choice, an extension and a restriction.
- The keys of descendants available to a keyref higher up.
- Tests through `Checkr.validate` for both gaps.

## Acceptance Criteria

- A duplicate under an `xs:unique` on a nested element gives a `UNIQUENESS_VIOLATION`, one and two levels deep.
- With the key on a child, a correct reference is valid and a wrong one gives a `REFERENCE_VIOLATION`.
- A key declared on a sibling of the keyref's element, or on an ancestor, is still not found.

## Out of Scope

- Comparing values by type (CK-024).

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- The CK-008 outcome links the W3C test `elemZ015` and a `ref` in the extension of a named type to this gap. Fixing
  that `ref` is separate work.

## Dependencies

CK-022, which changes how field values are collected. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/validator src/lib/xsd src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

**Parsing.** `ParseNestedElementsStep` runs `ParseIdentityConstraintsStep` on every nested element, wherever it is
declared. `identityConstraints` is now one of the `DECLARATION_FIELDS`: without that, an element that extends or
restricts a type in place lost its constraints, global elements included.

**Validation.** `checkElement` in `steps/identityConstraints.ts` visits the whole document bottom-up and returns the
values of each key and unique. `passedUp` merges those of the children and drops a value that two of them have. An
element's own values win over that. No nodes are stored: a child selects only inside itself, so the same value from two
children always belongs to two nodes. Each node is checked against the first declaration that matches it.

W3C: 6 tests fixed, none added. The maintainability baseline lost one entry.

**Left out:**

- Members of a substitution group, elements matched by `xs:any` and children that `xsi:type` adds are not visited, so
  their constraints are ignored and their keys not found. It is under "Known Limitations". No brief yet.
- A `ref` in the extension of a named type (CK-008) is still not read, but nothing blocks it now: with the mapping in
  `extension.ts` deleted, `elemZ015` passes and the W3C result is the same. No brief yet.

**Surprises:** errors of descendants now come before those of the element itself. A correct reference to a value that
two children both have is a `REFERENCE_VIOLATION`; XSD asks for that.

Release as `fix:`, visible in both directions.
