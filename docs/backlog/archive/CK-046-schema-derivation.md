---
id: CK-046
title: Reject a schema with an invalid derivation or default value
area: xsd
priority: P2
status: done
depends_on: [CK-042, CK-045]
required_context: [docs/adr/ADR-034-schema-validation.md, src/lib/xsd/resolvers/modules/TypeExtender.ts, src/lib/xsd/resolvers/modules/TypeRestrictor.ts, src/lib/xsd/resolvers/modules/GroupResolver.ts]
optional_context: []
estimate: L
touches_harness: true
---

## Context

The rules for deriving a type are not checked, nor is a `default` or `fixed` value against its type. Decision: ADR-034.

## Must Follow

- Structures 1.0: 3.4.6 and 3.14.6 for types, 3.3.6 for elements and substitution groups, 3.2.6 for attributes.
- A circular substitution group and a circular `xs:group` give `SCHEMA_INVALID`, not `PARSE_ERROR`. The owner decided this on
  2026-12-28, and ADR-026 and ADR-027 say so.

## Do Not

- Do not reject a schema that the W3C suite calls valid, except as ADR-034 says. If the tests contradict each other, stop
  and report which.

## Deliver

- Errors for a derivation that `final` forbids, a base of the wrong kind, a list of lists, a type that derives from itself,
  and a circular substitution group.
- `SCHEMA_INVALID` for an `xs:group` that contains itself with no element in between. `GroupResolver` throws a plain error for
  it today, which becomes `PARSE_ERROR`. A valid recursive schema that checkr does not support keeps `PARSE_ERROR`.
- Errors for attributes and an `xs:anyAttribute` that a restriction may not have.
- Errors for a `default` or `fixed` that its type does not accept, and for one on an `xs:ID`.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- `<xs:element type="xs:int" default="abc"/>` gives `SCHEMA_INVALID`.
- No W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The rules of the other steps of ADR-034.

## Risks

- Breaking: schemas that work today are rejected. Release as `feat!:` and say which.
- W3C `ste110` calls a union that contains itself valid, so a check for circular types must not reject it. A check that follows
  union members must still end.
- An earlier attempt made 78 unit tests fail. Some use a schema that these rules reject, such as an attribute group that refers to
  itself. Correct such a schema, but keep what the test checks.

## Dependencies

CK-042, CK-045. Fixes tests in the W3C baseline: run `npm run conformance -- --shrink` (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

Four checks in `src/lib/xsd/checks/` run around `checkFacets`, each only when those before found nothing: `checkCycles`,
`checkDerivations`, `checkDeclarations` (`values.ts`) and `checkAttributes` (`attributeUses.ts`). They find what a name refers to with
`Definitions`, and `checkFacets` now does too. Tests: `src/lib/core/schemaDerivation.test.ts`.

- W3C: 146 tests fixed and none newly failing; 36,565 to 36,711 of 38,098 pass.
- JavaScript in `dist`: 560,924 to 621,804 bytes (+60.9 kB), measured after `npm run clean`.
- Benchmark: a cold run takes about 9.2 ms, against 8.8 to 9.3 ms before. Repeated calls take about 0.253 ms instead of 0.246 ms. A
  schema with 80 complex types, 40 of them restrictions, takes 3.5 ms per call instead of 2.8 ms.

What would surprise you:

- An attribute without a type is an `xs:anySimpleType`. So a restriction that repeats `<xs:attribute name="a" use="required"/>` for an
  `xs:int` of the base is rejected: it must repeat the type. `TypeRestrictor` used to take the type of the base; that is gone.
- `xs:simpleContent` can only restrict a complex type. That form does not apply range and digit facets to documents, nor the built-in
  type. It did not before either, but `base="xs:int"` did work and is now rejected. See "Known Limitations" in `docs/type-system.md`.
- `xs:anySimpleType` cannot be the base of an `xs:restriction` in a simple type. The W3C suite rejects it.
- `final="#all"` on a simple type also forbids an extension with simple content.
- `GroupResolver` still throws for a group that contains itself through a reference with `maxOccurs="0"`: that is correct, so it keeps
  `PARSE_ERROR`.
- The resolvers no longer look at `final`, and `DERIVATION_BLOCKED` now only comes from `block`.
- Tests with an invalid schema were corrected. Removed: an attribute with an inline type that a restriction repeats without a type, and
  a wrong `default` in a document. No correct schema can have those.
- Left over: `nestedElement.ts` still reads `final` on a local element into `XSDElement.final`, which nothing uses; CK-043 already
  rejects it there. Removing it shrinks the maintainability baseline, which this brief does not ask for.
- Not done: the union of two `xs:anyAttribute` that XSD 1.0 cannot express (W3C `wildZ013`), a union with only an annotation in it
  (`stE012`, a structure rule), and an `xs:all` in an extension (`ctH013`), which is for CK-047.

Release as `feat!:`. Rejected now, and accepted before: a circular type, substitution group or attribute group; a base of the wrong kind
or one that is `final`; a list of lists; an extension or restriction that is mixed when its base is not, or an extension the other way
around; a member of a substitution group whose type does not derive from that of the head; an attribute that is there twice, or two
of type `xs:ID`; attributes that a restriction may not have; an attribute with a complex type; and a `default` or `fixed` that does not
fit its type or is on an `xs:ID`. A circular `xs:group` was `PARSE_ERROR` and is now `SCHEMA_INVALID`, also when nothing uses it.
