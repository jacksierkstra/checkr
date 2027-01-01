# XSD 1.1: what is missing

Measured on 2026-12-31 on the code of commit `f953e57`, against suite commit `7bc3365c`. Decisions: [ADR-028](../adr/ADR-028-xsd-11-support.md) and
[ADR-029](../adr/ADR-029-xpath-evaluation.md). Work: CK-060 to CK-079.

## Result

40,074 tests with one schema document apply to XSD 1.1. checkr, which has no 1.1 mode yet, gives the right verdict for 38,810 of them and
the wrong one for 1,264. Of those, 25 are in `scripts/conformance/unreachable.json` already.

| Kind of failure | Tests |
| --- | --- |
| Valid schema rejected | 1,148 |
| Invalid document accepted | 45 |
| Valid document rejected | 39 |
| Invalid schema accepted | 32 |

So checkr rarely accepts what 1.1 forbids: it mostly refuses schemas that use 1.1.

| Feature | Failing tests | Brief |
| --- | --- | --- |
| Assertions | 293 | CK-072 |
| New types and `explicitTimezone` | 188 | CK-061 |
| Open content | 150 | CK-068 |
| Type alternatives | 130 | CK-073 |
| `xs:all` | 129 | CK-067 |
| `xs:ID` and `xs:ENTITY` | 115 | CK-063 |
| Patterns | 50 | CK-062 |
| Identity constraint `ref`, `xpathDefaultNamespace` | 39 | CK-065 |
| Wildcards | 34 | CK-066 |
| Default attributes | 22 | CK-064 |
| `targetNamespace` on a local declaration | 17 | CK-064 |
| Several substitution heads | 10 | CK-064 |
| Other | 87 | the table below |

A test has one label: the first feature, in the order of the measurement, that its schema uses. The order is: assertions, alternatives, open content,
types, `xs:all`, default attributes, identity constraints, local `targetNamespace`, heads, then `xs:ID`, patterns and wildcards by message or test set. A
test may need a second feature before it passes, so the numbers say where the work is, not what one brief will fix.

| Other | Examples | Brief |
| --- | --- | --- |
| `+INF`, year 0000, `24:00:00`, any text as `xs:anyURI` | `simple001`, `zone201`, `zone206`, `anyURI_b004_1354` | CK-061 |
| Unions: cycles, `xs:NOTATION`, `xs:anySimpleType` as a member | `s3_16_2si01`, `simple093`, `stE053` | CK-061 |
| `final="extension"` on a simple type, the namespace `XMLSchema-datatypes` | `simple003`, `d3_1si01` | CK-061 |
| An element next to a wildcard that also accepts it | `addB121`, `addB153`, `particlesFb003` | CK-066 |
| A restriction that 1.0 rejects and 1.1 accepts | `addB118`, `groupH021v`, `particlesHb008`, `particlesT002`, `particlesZ023` | CK-069 |
| Attribute groups that contain themselves | `attgC010`, `attgD015` | CK-064 |
| `use="prohibited"` with `fixed`, `ref="xsi:type"` | `attP029`, `complex009` | CK-064 |
| An `xs:ID` twice for one element | `elemZ016` | CK-063 |
| A wrong value of a `vc:` attribute | `vc902`, `vc904` | CK-060 |

### Schemas in several documents

Not in the numbers above: the runner skips a schema that names other documents, and a test with several schema documents. This is how they do today, when
checkr only gets the first document. Work: CK-076 to CK-079 ([ADR-036](../adr/ADR-036-schemas-from-the-caller.md)).

| Construct in the first document | 1.0: right | 1.0: wrong | 1.1: right | 1.1: wrong |
| --- | --- | --- | --- | --- |
| `xs:import` | 849 | 49 | 886 | 65 |
| `xs:include` | 70 | 14 | 87 | 30 |
| `xs:redefine` | 103 | 49 | 104 | 58 |
| `xs:override` | – | – | 8 | 83 |
| Several of these | 13 | 7 | 12 | 9 |
| Several schema documents in the test | 149 | 5 | 151 | 29 |
| Total | 1,184 | 124 | 1,248 | 274 |

`xs:override` includes 5 tests that also have an `xs:import`. Most of these schemas have two to four documents, and the suite has nearly all of them.

### Limits

- The suite records only valid or invalid, so a test can pass for the wrong reason. Many tests with an invalid 1.1 schema pass today because
  checkr rejects every such schema. They can start to fail when a feature is added.
- The measurement was a throwaway script on `judge` and `testSets` of `scripts/conformance/`. It took the `expected` elements that apply to 1.1. CK-060
  makes the runner do this; its numbers replace these.
- No failing schema has `vc:minVersion` on its `xs:schema`, so detection by that attribute would not have helped here.

## What changed since XSD 1.0

From Structures 1.1, appendix G, and Datatypes 1.1, appendix I. Left out: editorial changes and the PSVI, which checkr does not expose.

| Change | Brief |
| --- | --- |
| Conditional inclusion (`vc:`) | CK-060 |
| An element and a wildcard may compete; the element wins | CK-066 |
| `notNamespace`, `notQName`, `##defined`, `##definedSibling` | applied since CK-053; restrictions in CK-066 |
| Every union of attribute wildcards can be expressed | CK-066 |
| An element that a wildcard accepts must have a type that fits a declaration with its name in the same content | CK-066 |
| `xs:all`: `maxOccurs` above 1, wildcards, references to groups, extension | CK-067 |
| `xs:openContent`, `xs:defaultOpenContent` | CK-068 |
| A restriction is valid when it accepts no more than its base | CK-069 |
| `xs:assert`, `xs:assertion` | CK-072 |
| `xs:alternative`, `inheritable`, `xs:error` | CK-073 |
| Attributes: `defaultAttributes`, `targetNamespace` on a local declaration, circular attribute groups | CK-064 |
| Several heads in `substitutionGroup` | CK-064 |
| `mixed` on `xs:complexType` and `xs:complexContent` may not differ | CK-064 |
| Several `xs:ID` attributes; defaults on `xs:ID`; rules for `xs:ID`, `xs:IDREF` and `xs:ENTITY` in lists, unions and defaults | CK-063 |
| Identity constraints with `ref`; skipped nodes do not count | CK-065 |
| `xs:anyAtomicType`, `xs:dateTimeStamp`, `xs:yearMonthDuration`, `xs:dayTimeDuration`, `explicitTimezone` | CK-061 |
| `+INF`; year 0000 is 1 BCE; time zones are part of a date | CK-061 |
| Unions of unions; a union may not contain itself; a union without members | CK-061 |
| Positive and negative zero are equal but not identical; `NaN` is the same as itself in an enumeration or key | CK-061 |
| `xs:override` | CK-079 |
| XML 1.1 names and characters | optional in the specification; not planned |
| Types and facets of the implementation's own | optional; not planned |

## XPath

The three uses differ (Structures 1.1, 3.12.4, 3.13.4 and Datatypes 1.1, 4.3.13):

| | `xs:assert` | `xs:assertion` | `xs:alternative` |
| --- | --- | --- | --- |
| Context | The element, as a root without a parent | None: `.` is an error | The element with only its attributes |
| `$value` | The typed value of simple content, else empty | The typed value | Not there |
| Types | Attributes and descendants are typed, the element itself is not | Typed | Nothing is typed |
| A dynamic or type error | The assertion fails | The value is invalid | The alternative is not chosen |
| Syntax that must be supported | XPath 2.0 | XPath 2.0 | A small subset: `and`, `or`, `not()`, comparisons, attributes, literals, casts |

A static error, such as a syntax error or an unknown function, is a mistake in the schema. Comments are not visible to an assertion by default. `doc()` and
`collection()` find nothing.

The suite has 215 different expressions. They use:

- paths over the axes child, descendant, attribute, self, `preceding` and `following-sibling`, with predicates, `position()` and `last()`
- `=` next to `eq`, `lt`, `is`; arithmetic with `div`, `idiv` and `mod`; ranges; `if`; `every ... satisfies`
- `instance of`, `castable as`, `cast as` and constructors such as `xs:date(...)`
- the functions `count`, `string-length`, `not`, `ends-with`, `starts-with`, `contains`, `current-date`, `current-dateTime`, `data`, `empty`, `exists`, `string`,
  `number`, `concat`, `distinct-values`, `normalize-space`, `substring-after`, `local-name`, `node-name`, `namespace-uri`, `in-scope-prefixes`, `resolve-QName`,
  `namespace-uri-from-QName`, `root`, `base-uri`, `static-base-uri`, `default-collation`, `implicit-timezone`, `doc`, `collection`, `true`

### Engines

Read from the npm registry and the README of each package on 2026-12-31.

| | XPath | Last release | Runtime dependencies | Unpacked | Remarks |
| --- | --- | --- | --- | --- | --- |
| `document.evaluate` | 1.0 | – | – | – | Not in Node.js itself; jsdom has it, xmldom does not (CK-010) |
| fontoxpath 3.34.0 | 3.1 | 2025-12-24 | `prsc`, `xspattern` | 665 kB | No documented way to give nodes a schema type; its README reports known issues with xmldom |
| xpath2.js 1.0.0-alpha-6 | 2.0 | 2021-03-27 | None | 317 kB | Alpha |
| @designliquido/xpath | Says 2.0 to 3.1 | 2026-08-13 | None | 1.7 MB | The registry calls its latest version 0.0.0; not examined further |

The owner chose an engine of checkr's own.
