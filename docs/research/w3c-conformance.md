# W3C XSD conformance: first baseline

Measured on 2026-12-27 with `npm run conformance -- --report`, against suite commit `7bc3365c`. Node.js 18, 20 and 26
give identical results. For current numbers, run the command again.

## Result

26,695 of 38,098 tests pass (70.1%).

| Contributor | Passed | Run |
| --- | --- | --- |
| NIST | 17,196 | 23,170 |
| Microsoft | 8,343 | 13,220 |
| Sun | 1,072 | 1,561 |
| Saxonica | 62 | 101 |
| IBM | 21 | 43 |
| Boeing | 1 | 3 |

| Kind of failure | Tests |
| --- | --- |
| Invalid document accepted | 6,083 |
| Invalid schema accepted | 3,136 |
| Valid document rejected | 1,782 |
| Crash: `XPathResult is not defined` | 262 |
| Crash: invalid regular expression | 125 |
| Valid schema rejected | 15 |

Not run: 2,250 tests for XSD 1.1 only, 1,154 whose schema uses import, include, redefine or override, 154 with several
schema documents, 55 without a schema document, and 24 without a single expected result.

## Causes

Each was confirmed with a minimal schema. How many tests each one explains is not measured, except for the crashes and
the accepted schemas: several causes can hit the same test.

| Cause | Where | Brief |
| --- | --- | --- |
| Identity constraints use `doc.evaluate`, which xmldom lacks. Unit tests run in jsdom, so they miss it. | `src/lib/validator/pipeline/steps/identityConstraints.ts` | CK-010 |
| Patterns go straight into `new RegExp`: not anchored (`a\|b` accepts `bx`), and XSD-only syntax fails or throws. | `type.ts`, `constraints.ts`, `attributes.ts` | CK-011 |
| An element with a named type loses `length`, digit facets, list and union. A restricted list is then measured in characters, not items. | `src/lib/xsd/resolvers/modules/PropertyMerger.ts` | CK-012 |
| Nothing checks that the schema itself is valid. | no such step exists | CK-013 |
| A named simple type on an attribute is never resolved, so none of its facets apply. | `src/lib/xsd/resolvers/modules/ElementResolver.ts` | CK-014 |
| Range facets are skipped for many built-in types on elements. | `src/lib/validator/pipeline/steps/type.ts` | CK-004 |

NIST, the largest set, fails mostly on lists (`length`, `minLength`, `maxLength`: 2,774 tests) and on the four range
facets of atomic types (1,959 tests).

## Limits

- The suite records only valid or invalid, so a test can pass for the wrong reason. Fixing one bug can therefore
  uncover another and turn a passing test into a failing one.
- The runner uses the Node.js path (xmldom). The browser path is covered only by the unit tests.
