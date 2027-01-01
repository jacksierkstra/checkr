---
id: CK-061
title: Add the simple types and facets of XSD 1.1
area: xsd
priority: P1
status: done
depends_on: [CK-060]
required_context: [docs/research/xsd-11.md, docs/type-system.md, docs/adding-an-xsd-feature.md]
optional_context: [docs/adr/ADR-034-schema-validation.md]
touches_harness: true
estimate: L
---

## Context

XSD 1.1 adds four built-in types and the facet `explicitTimezone`, and changes the values of some types. 188 W3C tests fail on the new names, and a
large part of the 87 under "other" in the research note on the changed values. XPath (CK-071) needs these types as well.

## Must Follow

- Without `xsdVersion: "1.1"` nothing changes: the existing tests pass unchanged, and the W3C results for XSD 1.0 stay the same.
- The new types go in the tables that the others are in: `BUILTIN_TYPE_NAMES`, `BUILTIN_BASES`, `BUILTIN_TYPES` and `TO_DATE_TIME`. `faultsOf` stays the only check of a value.
- The rules are those of Datatypes 1.1. Name the section in a comment where 1.1 and 1.0 differ.

## Do Not

- Do not add a test to a W3C baseline. If a fix makes a test fail, stop and report which.
- Do not change the pattern dialect (CK-062).

## Deliver

- `xs:anyAtomicType`, `xs:dateTimeStamp`, `xs:yearMonthDuration` and `xs:dayTimeDuration`, in the schema and in `xsi:type`. `xs:error`, which no value fits.
- The facet `explicitTimezone` (4.3.14), with its rules for `fixed` and for a restriction.
- Values: `+INF`; the year 0000, with leap years before the common era shifted by one; `24:00:00` as the start of the day; any text as `xs:anyURI`; zero, negative zero and `NaN` in enumerations and keys.
- Unions: one that contains itself or a type derived from it is an error, and one without members is allowed. `xs:NOTATION`, `xs:anySimpleType` and `xs:anyAtomicType` as a member, item or base by the rules of 1.1.
- `final="extension"` on an `xs:simpleType`. A type of the namespace `http://www.w3.org/2001/XMLSchema-datatypes` is an error.
- Tests through `Checkr.validate`, with one that shows that 1.0 mode still rejects or judges it as before.
- `docs/xsd-support.md` lists the feature, and `docs/type-system.md` says how it works.

## Acceptance Criteria

- `explicitTimezone.testSet`, `dateTimeStamp.testSet`, `yearMonthDuration.testSet`, `dayTimeDuration.testSet` and `Zone.testSet` pass for 1.1, except for tests that need another brief.
- `<xs:minInclusive value="0000-01-01T12:00:00"/>` is accepted in 1.1 mode and rejected in 1.0 mode.
- The outcome has the number of W3C tests fixed for XSD 1.1, the growth of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- The facet `xs:assertion`: CK-072.
- XML 1.1 names.

## Risks

- A shift of the years before the common era touches `compareValues`, which 1.0 uses as well.
- The suite may contradict the specification on unions with special members. Report such a test instead of bending the rule.

## Dependencies

CK-060. Shrinks the W3C baseline for XSD 1.1 (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

XSD 1.1 mode has the new types, `explicitTimezone`, the changed values and the rules for unions. `explicitTimezone`, `dateTimeStamp`, `yearMonthDuration`, `dayTimeDuration`
and both `Zone` test sets have no failures left. For XSD 1.1, 234 W3C tests are fixed and `baseline-1.1.json` went from 1,245 to 1,011 tests. XSD 1.0 has the same results.
The JavaScript in `dist` grows by 3.2%.

The owner approved on 2027-01-01:

- `ste110/ste110` and `ste110/ste110.i` are in `unreachable.json` for 1.1. They expect a union that contains itself to be valid, and `s3_16_2si05` expects the opposite.
- A written `<xs:union/>` without members stays `SCHEMA_INVALID`, unlike this brief says: Structures 1.1, 3.16.3 requires a member. Only `xs:error` has none.
- `xs:NOTATION` as a member of a union is accepted in the schema, but the member accepts no value. `simple093` expects the schema to be invalid and `particlesZ007` expects it to
  be valid, so `simple093` stays in the baseline.

A `SimpleType` has the version of its schema, so `faultsOf`, `isSame` and `valueKey` apply the right rules without asking for it.
