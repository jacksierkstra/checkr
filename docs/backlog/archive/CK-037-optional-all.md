---
id: CK-037
title: Validate an optional xs:all as a unit
area: validator
priority: P2
status: done
depends_on: []
required_context: [src/lib/xsd/pipeline/steps/nestedElement.ts, src/lib/xsd/resolvers/modules/GroupResolver.ts, src/lib/validator/pipeline/steps/requiredChildren.ts, src/lib/validator/pipeline/steps/allChildren.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

`minOccurs="0"` on an `xs:all` is ignored, so its elements stay required. On a reference to a group with an `xs:all`, each
element becomes optional by itself. Measured through `Checkr.validate` on 2026-12-27, with required elements `a` and
`b` and an optional `o`, in an `xs:all minOccurs="0"`:

| Document | Result | Should be |
| --- | --- | --- |
| `<r/>` | `MISSING_REQUIRED_ELEMENT`, twice | valid |
| `<r><a/></r>` | `MISSING_REQUIRED_ELEMENT` for `b` | the same |
| `<r><o/></r>` | `MISSING_REQUIRED_ELEMENT`, twice | the same |
| `<r><b/><a/></r>` | valid | valid |

## Must Follow

- The `xs:all` is absent as a whole, or complete: one of its elements in the document makes the required ones required.

## Do Not

- Do not make each element optional by itself.

## Deliver

- The rows above, with a test through `Checkr.validate` for each, in place and through an `xs:group` reference.
- The entry on the optional reference to an `xs:all` group under "Known Limitations" in `docs/type-system.md` removed.

## Acceptance Criteria

- Every row above gives the right result, for an `xs:all minOccurs="0"` and for `<xs:group ref="G" minOccurs="0"/>`.
- An `xs:all` with `minOccurs="1"` gives the same results as before.
- No W3C test that passes today fails.

## Out of Scope

- An `xs:all` that occurs more than once: XSD 1.0 does not allow it.

## Risks

- Visible to users in both directions. Release as `fix:` and say so.
- The W3C test `mgD013.v` needs this once CK-015 checks the alternatives of a choice.

## Dependencies

None. May fix tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib/xsd src/lib/validator src/lib/core`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`

## Decision/Outcome

The members of an optional `xs:all` now carry `optionalAll: true` next to `inAll`, and keep their own `minOccurs`.
`ParseNestedElementsStep` sets it for `xs:all minOccurs="0"`, `GroupResolver` for an optional reference to an `xs:all`
group. `validateRequiredChildren` skips these members while none of them is in the document.

What may surprise:

- It is a separate field because ADR-025 fixes `inAll` as a boolean.
- `ElementResolver` keeps `optionalAll` for an `xs:element ref`, but not `inAll`. So elements that an `xs:all` declares
  with `ref` must still stand in the order of the schema, which rejects correct documents. That bug is older, also hits
  `minOccurs="1"`, and fixing it would break the criterion that those results stay the same. It is now listed under
  "Known Limitations" in `docs/type-system.md` and has no brief yet.

Left out: an `xs:all` nested in an `xs:choice` or `xs:sequence`, which XSD 1.0 does not allow, behaves as before.

W3C: `addB31.v` and `mgAa003.v` fixed, none added.

Release as `fix:`: an empty optional `xs:all` now passes, and an incomplete one through a group reference now fails.
