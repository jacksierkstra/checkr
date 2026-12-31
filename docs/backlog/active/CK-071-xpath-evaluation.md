---
id: CK-071
title: Evaluate XPath 2.0 expressions on typed values
area: xsd
priority: P1
status: todo
depends_on: [CK-061, CK-070]
required_context: [docs/adr/ADR-029-xpath-evaluation.md, docs/research/xsd-11.md]
optional_context: [docs/type-system.md]
estimate: L
---

## Context

Second half of the engine of ADR-029: it evaluates what CK-070 compiles. What makes it different from other engines is that nodes have the types of the schema, so `@min le @max` compares numbers.

## Must Follow

- Values are compared, cast and checked with `compareValues`, `isSame` and `isValidBuiltinType`. The rules of a type are not written a second time.
- The engine sees nodes through an interface: name, parent, children, attributes, text, and typed value. The validator implements it on the DOM and `Assessments` (CK-072). Absent attributes with a default are attributes too.
- The current date and time, and the implicit time zone, are the same during one call of `validate()`.

## Do Not

- Do not read `Element` types or the schema from the engine.
- Do not catch programmer errors: only an XPath error makes an evaluation fail (ADR-018).

## Deliver

- Sequences, atomization, the effective boolean value, general and value comparisons with the rules for untyped values, node comparisons, and document order.
- Arithmetic on decimals without rounding, on doubles, and on dates and durations as far as the tests use it.
- Casts and constructors for the built-in types, `instance of` and `castable as`, with the type hierarchy of XSD.
- The functions that the research note lists, and the common ones next to them: `sum`, `avg`, `min`, `max`, `abs`, `round`, `floor`, `ceiling`, `substring`, `substring-before`, `upper-case`, `lower-case`, `matches`, `string-join`, `tokenize`, `name`, `exactly-one`, `false`, `boolean`, `index-of`, and the parts of dates.
- XPath errors as one kind of result, with the reason, that callers turn into a failed assertion.
- The list of supported functions and syntax in `docs/xsd-support.md`.

## Acceptance Criteria

- Unit tests cover each function and operator, and an untyped value next to a number, a string and a date.
- `0.1 + 0.2 = 0.3` is true for decimals. `() = 1` is false, and `() eq 1` is the empty sequence.
- `doc('x.xml')` and `collection()` give an XPath error or nothing, and never load anything.
- The outcome has the growth of the JavaScript in `dist`.

## Out of Scope

- Wiring it to `xs:assert`, `xs:assertion` and `xs:alternative`: CK-072 and CK-073.
- Collations other than that of code points.

## Risks

- `matches` and `tokenize` use a pattern dialect that differs from that of XSD: it has `^`, `$` and flags. `xsdPattern.ts` cannot be used as it is.
- An expression from a schema can be slow, such as nested `every` over all descendants. Say in the outcome what a schema author can cause; schemas count as trusted input unless the owner says otherwise.

## Dependencies

CK-061 for the types, CK-070 for the tree.

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome
