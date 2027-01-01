---
id: CK-071
title: Evaluate XPath 2.0 expressions on typed values
area: xsd
priority: P1
status: done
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

`evaluateXPath(expression, context)` in `src/lib/xsd/xpath/evaluate.ts` takes what `compileXPath` gives, and returns `{ holds }`, the effective boolean value, or `{ error }`
with the reason. All three callers need a boolean and nothing else, so there is no function that returns the sequence. Nothing in `Checkr` uses it yet: CK-072 and CK-073 do.

What the caller gives is in `item.ts`:

- `XPathNode`, the nodes. Next to what this brief lists it has `type` and `isNil` for `instance of`, and `namespaces` for `resolve-QName`. The same node must be the same
  object each time, because `is`, `union` and document order compare objects. `typedValue` is undefined for an element with only elements in it, which is an error to read.
- `DynamicContext`, with `now`: one xs:dateTime with a time zone for a whole `validate()`, such as `new Date().toISOString()`. Its zone is the implicit one.
- An `AtomicValue` is a built-in type with its text, already normalised. A value of xs:QName needs its `namespace` too. A value without a type is `xs:untypedAtomic`, not
  `xs:anySimpleType`.

The JavaScript in `dist` grows by 23.7%, from 223,943 to 277,095 characters without source maps. The W3C results stay the same.

What a schema author can cause; schemas count as trusted input:

- Time: nested loops over all descendants are quadratic or worse. `every $x in a satisfies count(a) > 1` takes 0.8 s for 10,000 elements. A single pass over them takes about
  15 ms, also with `distinct-values`. `distinct-values` of many different dates is quadratic.
- A pattern of `matches` or `tokenize` can backtrack without end, as an `xs:pattern` already can. It can come from the document when the expression takes it from there.
- Memory: a range `a to b` of more than a million items is an XPath error. Dates and durations too large to be exact are one too, because a document can hold them.

Left out or different:

- `base-uri` and `static-base-uri` are empty, because checkr does not know where a document comes from. The W3C tests `cta0021` and `cta0024` need them, so CK-073 cannot pass
  those with `full-xpath-in-CTA`.
- A `/` or `//` at the start is an error, as XPath says for a tree whose root is an element. The W3C schemas with such an expression are all in `instance_invalid` folders; the single tests were not run.
- A quotient of decimals has 20 digits more than its operands, and is cut off there. Calculations with fractions of seconds are rounded to microseconds.

What would surprise you:

- Types are strict, as XPath 2.0 asks: `string-length(@a)` and `@a = '1'` are errors when `@a` is an xs:integer, and `@a eq 1` is one when it has no type.
- `compareValues` does most comparisons, but not those where XPath differs: NaN does not equal itself, strings and booleans have an order, a name has a namespace, and a date
  without a time zone gets the implicit one.
- `translatePattern` in `xsdPattern.ts` is now shared. A dialect says which tokens mean something else, so classes, escapes and blocks are translated in one place.
- `(@type cast as xs:float)='float'` of `s3_12si06`, which CK-070 left to the evaluation, gives an error here. The W3C test calls the schema invalid for it.
