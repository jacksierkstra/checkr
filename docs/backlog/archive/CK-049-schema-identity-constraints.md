---
id: CK-049
title: Reject a schema with an invalid identity constraint or notation
area: xsd
priority: P3
status: done
depends_on: [CK-042, CK-043]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/validator/utils/identityPath.ts]
optional_context: []
estimate: M
touches_harness: true
---

## Context

The `xpath` of a selector or field is not checked against the subset that XSD allows, nor is a `keyref` against its key. Decision: ADR-034.

## Must Follow

- Structures 1.0, 3.11.6 and 3.12.6.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for an `xpath` outside the subset, a `keyref` with another number of fields than its key, and an `xs:NOTATION` used
  without an enumeration.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- A selector with `xpath="a[1]"` gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.

## Dependencies

CK-042, CK-043. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

`checkIdentityConstraints` (`src/lib/xsd/checks/identityConstraints.ts`) checks each `xpath` and compares the fields of a keyref with
those of its key. `checkNotations` (`notations.ts`, next to it) checks the use of `xs:NOTATION`. The pattern of one step moved to
`src/lib/xsd/utils/identityStep.ts`, so that the check and the validator read an `xpath` in the same way. Tests:
`src/lib/core/schemaNames.test.ts`.

- W3C: 12 tests fixed and none newly failing; 36,992 to 37,004 of 38,098 pass.
- JavaScript in `dist`: 677,609 to 691,188 bytes (+13.6 kB), measured after `npm run clean`.
- Benchmark schema: a repeated call takes 0.277 ms instead of 0.268 ms, and a cold one about 10.8 ms instead of 10.2 ms. A schema with
  80 keys and 80 keyrefs takes 12.7 ms instead of 12.0 ms. Do not compare these with the numbers in CK-048: the machine was slower.

What would surprise you:

- `xs:NOTATION` as a member type of a union is accepted. Datatypes 1.0, 3.2.19 forbids it, but the W3C suite calls such a schema
  valid (`particlesZ007`).
- Two rules that the brief does not name came along, because the W3C tests on notations need them: a notation has a `public` or a
  `system`, and an enumeration of `xs:NOTATION` names a notation that the schema declares. As everywhere, a name without a prefix is
  in the default namespace: with a `targetNamespace` and no `xmlns`, `value="png"` does not find the notation `png`.
- A type that restricts `xs:NOTATION` without an enumeration is only an error where it is used.
- `notationDeclaration.test.ts` used `xs:NOTATION` directly. Its schemas now have an enumeration.
- The check of declared notations in `validateAttrType` now only repeats what the enumeration already reports. It was left in place:
  removing it changes the maintainability baseline, which this brief does not cover. An `xsi:type="xs:NOTATION"` still needs the one
  for elements.

Release as `feat!:`. Rejected now, and accepted before: an `xpath` such as `a[1]`, `//a` or an empty one, or with a prefix that is not
declared; a keyref with another number of fields than its key; `xs:NOTATION` without an enumeration; an enumeration of a notation that
does not exist; and a notation without `public` and `system`.
