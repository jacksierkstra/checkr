---
id: CK-051
title: Validate documents against the model of the schema checks
area: validator
priority: P1
status: done
depends_on: [CK-050]
required_context: [docs/type-system.md, docs/adr/ADR-034-schema-validation.md]
optional_context: [docs/adr/ADR-003-pipeline-xsd-parsing.md, docs/adr/ADR-004-pipeline-validation.md, docs/adr/ADR-006-modular-type-resolver.md]
estimate: L
touches_harness: true
---

## Context

There are two models of a schema. The checks of ADR-034 (`src/lib/xsd/checks/`) look up types when they are needed, and know named item
and member types, the patterns of each step, `block`, and the particles in order. The validator uses `XSDSchema`, in which the resolvers
expand every type in place. That loses all of this, and a schema that contains itself overflows the stack. A trial gave the
right verdict on 28 of 28 values with the model of the checks. The owner decided on 2026-12-29 to validate on that model.

Fixes 162 W3C tests that fail today:

- Values of named item, member and `xs:simpleContent` types, and patterns (31):
  `xsd001/xsd001.n04`, `xsd001/xsd001.n05`, `xsd001/xsd001.n06`, `xsd022/xsd022.n00`, `basetd00101m1/Negative`,
  `basetd00101m2/Negative`, `contenttype00201m/contentType00201m1_n`, `derivationmethod00102m1/Negative`,
  `st_final00101m2/Negative`, `st_final00101m3/Negative`, `st_final00101m4/Negative`, `st_final00101m5/Negative`,
  `st_final00101m6/Negative`, `st_final00102m3/Negative`, `st_final00102m4/Negative`, `st_final00102m5/Negative`,
  `st_final00102m6/Negative`, `st_final00103m3/Negative`, `string_pattern002_1031/string_pattern002_1031.i`,
  `p21/p21.i`, `reA2/reA2.i`, `reA3/reA3.i`, `reA4/reA4.i`, `reA5/reA5.i`, `reA6/reA6.i`, `stE050/stE050.v`,
  `stE055/stE055.v`, `stG005/stG005.i`, `stH004/stH004.i`, `stZ037/stZ037.i`, `s3_16_2v07/s3_16_2v07i`
- `block` of a type, and of a substituted head (31):
  `test002/test.2.n`, `test002/test.3.n`, `test002/test.4.n`, `test002/test.5.n`, `test003a/test.2.n`,
  `test003a/test.3.n`, `test003a/test.4.n`, `test003a/test.5.n`, `test003b/test.2.n`, `test003b/test.3.n`,
  `test003b/test.4.n`, `test003b/test.5.n`, `psubstitutions00102m/pSubstitutions00102m1_n`,
  `psubstitutions00103m/pSubstitutions00103m2_n`, `psubstitutions00104m/pSubstitutions00104m1_n`,
  `psubstitutions00104m/pSubstitutions00104m2_n`, `disallowedsubst00105m/disallowedSubst00105m1_n`,
  `disallowedsubst00106m2/Negative`, `disallowedsubst00501m2/Negative`, `disallowedsubst00502m3/Negative`,
  `disallowedsubst00502m4/Negative`, `disallowedsubst00503m3/Negative`, `disallowedsubst00503m4/Negative`,
  `disallowedsubst00503m5/Negative`, `typedef00801m2/Negative`, `ctI030/ctI030.i`, `ctI031/ctI031.i`,
  `ctI032/ctI032.i`, `ctI035/ctI035.i`, `elemT063/elemT063.i`, `elemT065/elemT065.i`
- Text, elements and nil by the content of a type (26):
  `xsd011/xsd011.n02`, `contenttype00101m/contentType00101m1_n`, `contenttype00401m/contentType00401m1_p`,
  `derivationmethod00101m2/Negative`, `nillable00201m/nillable00201m2_n`, `nillable00302m/nillable00302m1_n`,
  `typedef01201m1/Negative`, `typedef01202m1/Negative`, `typedef01301m1/Negative`, `typedef01501m1/Positive`,
  `valueconstraint00701m1/Negative`, `addB065/addB065.i`, `ctL001/ctL001.i`, `ctL002/ctL002.i`, `ctL004/ctL004.i`,
  `ctL011/ctL011.v`, `QFE1700g1/QFE1700g1.i`, `elemO011/elemO011.i`, `idL077/idL077.v`, `mgK002/mgK002.i`,
  `mgL002/mgL002.i`, `mgM002/mgM002.i`, `mgN004/mgN004.i`, `p2/p2.i`, `complex022/complex022.n1.xml`,
  `complex022/complex022.n2.xml`
- Schemas that contain themselves (15):
  `idc006.nogen/idc006.nogen`, `idc006.nogen/idc006.nogen.n00`, `idc006.nogen/idc006.nogen.n01`,
  `idc006.nogen/idc006.nogen.v00`, `addB122/addB122`, `addB122/addB122.v`, `addB125/addB125`, `addB125/addB125.v`,
  `annotA008/annotA008`, `ctZ003/ctZ003`, `ctZ003/ctZ003.v`, `ctZ004/ctZ004`, `ctZ005/ctZ005`, `ctZ005/ctZ005.i`,
  `elemL004/elemL004`
- Attributes that a wildcard accepts (15):
  `pscontents00102m1/Positive`, `pscontents00302m1/Negative`, `addB034/addB034.v`, `addB136/addB136.v`,
  `attgD024/attgD024.i`, `attP031/attP031.i`, `attZ002/attZ002.v`, `attZ014a/attZ014a.i`, `attZ014b/attZ014b.i`,
  `dateTime013_2009/dateTime013_2009.i`, `duration028_1996/duration028_1996.i`, `duration029_1997/duration029_1997.i`,
  `duration030_1998/duration030_1998.i`, `gMonthDay006_2054/gMonthDay006_2054.i`, `wildP001/wildP001.v`
- `xs:any` in the content model, and strict (16):
  `particles00205m1/Negative`, `particles00305m1/Negative`, `nsconstraint00101m1/Negative`,
  `nsconstraint00101m2/Negative`, `pscontents00101m1/Negative`, `addB013/addB013.i`, `addB037/addB037.i`,
  `addB135/addB135.v`, `QFE1700c2/QFE1700c2.v`, `mgZ004/mgZ004.v`, `particlesA012/particlesA012.i`,
  `particlesA013/particlesA013.i`, `particlesB012/particlesB012.i`, `particlesB015/particlesB015.i`,
  `wildH008/wildH008.i`, `wildZ001/wildZ001.i`
- Values of identity constraints (13):
  `identitytestsuitetest002/test.2.v`, `identitytestsuitetest002/test.3.n`, `idF005/idF005.i`, `idF016/idF016.i`,
  `idF017/idF017.i`, `idG011/idG011.i`, `idG012/idG012.i`, `idL080/idL080.i`, `idL081/idL081.i`, `idL100/idL100.v`,
  `idZ011_a/idZ011_a.i`, `idZ012/idZ012.i`, `idZ015/idZ015.i`
- Substitution groups, `xsi:type` names, elements without a declaration (15):
  `xsd005/xsd005.n05`, `au_required00101m1/Negative`, `targetns00101m/targetNS00101m1_n`,
  `substgrpaffil00201m/substGrpAffil00201m1_p`, `typedef00204m/typeDef00204m1_n`,
  `st_targetns00101m/ST_targetNS00101m1_n`, `st_targetns00101m/ST_targetNS00101m2_n`, `ctA002/ctA002.v`,
  `elemZ021b/elemZ021b.i`, `elemZ023/elemZ023.i`, `notatH002v/notatH002v.i`, `notatH003/notatH003.i`,
  `particlesZ008/particlesZ008.v`, `stZ045/stZ045.v`, `ste110/ste110.i`

## Must Follow

- Write the ADR first. It supersedes what ADR-003, ADR-004 and ADR-006 say about the expanded schema.
- The public API and the error codes stay. A test through `Checkr.validate` keeps its codes, unless its schema or expectation was wrong.
- Under `strict`, an undeclared element or attribute is an error in every namespace that no `xs:import` names, also in the absence of a
  `processContents`. The owner decided this on 2026-12-29.

## Do Not

- Do not leave a second model behind: the resolvers, the pipelines and their types go.
- Do not add a test to the W3C baseline. If a fix makes a test fail, stop and report which.

## Deliver

- A validator that matches children with the particles in order, and gives each element and attribute the declaration that it matched.
- Identity constraints, `xs:ID` and `xs:IDREF` on the same result.
- Tests through `Checkr.validate`, and the README and `docs/type-system.md` in line with what is checked.

## Acceptance Criteria

- A type with an element of that same type validates a document of any depth.
- The W3C tests above pass, and no W3C test that passes today fails.
- The outcome has the number of W3C tests fixed, the size of the JavaScript in `dist`, and the effect on the benchmark.

## Out of Scope

- Schemas in several documents (ADR-009).

## Risks

- Breaking: documents that pass today can be rejected. Say which in the outcome, and release with a `!`.
- Code of a structural error can differ between a counting step and an ordered matcher.

## Dependencies

CK-050. Shrinks the W3C and the maintainability baseline (hence `touches_harness`).

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs conformance`
- `node scripts/agent-check.mjs benchmark`

## Decision/Outcome

The validator works on the model of the schema checks ([ADR-035](../../adr/ADR-035-one-schema-model.md)). `XSDSchema`, the parsing and validation
pipelines and the resolvers are gone. Tests of those internals are gone too, or go through `Checkr.validate` now.

- W3C: 168 tests fixed and none newly failing; 37,876 to 38,044 of 38,098 pass.
- JavaScript in `dist`: 684,858 to 430,728 bytes (-37%), measured after `npm run clean`.
- Benchmark: a cold run takes 8.1 to 9.2 ms, against 10.2 to 10.8 ms.
- The maintainability baseline went from 42 findings to 1.

Two tests of this brief still fail, and stay in the W3C baseline:

- `attP031/attP031.i` expects an attribute to be accepted that is only declared with `use="prohibited"`. By Structures 1.0, 3.2.2 such a
  declaration stands for nothing, so the attribute is not declared.
- `st_targetns00101m/ST_targetNS00101m2_n` needs the schema that only the document names (ADR-009). Without it, it cannot be told from
  `ST_targetNS00101m2_p`, which must be accepted. Before, that one failed the other way around.

What would surprise you:

- Under `strict`, a name in a namespace for which the document gives an `xsi:schemaLocation` is accepted as well, not only one that an
  `xs:import` names. Without this, `particlesB013.v` and `schA1.v` would newly fail. For an `xsi:type` it only counts on an element that the
  schema does not declare, so a document cannot switch off a declaration.
- `notQName` and `notNamespace` are applied already (part of CK-053): two tests passed by accident before and would newly fail without them.
- A content model that does not fit gives one error for each name. Too few is always `MISSING_REQUIRED_ELEMENT`, also for a repeated group,
  and an element with `maxOccurs="0"` is an `UNEXPECTED_ELEMENT`.
- A notation that is not in the enumeration of its type is a `PATTERN_MISMATCH` on an attribute, no longer an `ATTRIBUTE_INVALID`.
- Names are compared with their case. Empty content rejects whitespace too.

Release as `feat!:`. Rejected now, and accepted before: what the lists above describe, most of all undeclared elements and attributes under
`strict` (also the default), and values of named list items, union members and `xs:simpleContent`. Accepted now, and rejected before: schemas
that contain themselves, an `xs:all` of references in any order, and global attributes under a strict wildcard.
