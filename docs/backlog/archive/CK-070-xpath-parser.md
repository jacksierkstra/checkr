---
id: CK-070
title: Compile XPath 2.0 expressions
area: xsd
priority: P1
status: done
depends_on: [CK-060]
required_context: [docs/adr/ADR-029-xpath-evaluation.md, docs/research/xsd-11.md]
optional_context: []
estimate: L
---

## Context

Assertions and type alternatives need XPath 2.0 (423 failing W3C tests). ADR-029 chose an engine of checkr's own. This brief turns the text of an expression into a checked tree; CK-071 evaluates
it. No W3C test passes because of this brief alone.

## Must Follow

- The grammar is that of the XPath 2.0 recommendation. The code names the production that a function reads.
- It belongs to the `xsd` layer, in a directory of its own, and knows nothing about DOM nodes or schemas. It gets the namespaces, the default element namespace and the names of variables.
- One table lists each function with its number of arguments. CK-071 fills in what they do.

## Do Not

- Do not add a dependency, a parser generator included.
- Do not accept what CK-071 will not evaluate.

## Deliver

- A tokenizer and parser for: `or`, `and`, the three kinds of comparison, ranges, arithmetic, `union`, `intersect`, `except`, `instance of`, `castable as`, `cast as`, unary signs, paths with all axes that the research note names, predicates, node tests, literals, variables, function calls, sequences, `if`, `for`, `some` and `every`, and comments.
- Static errors with a clear reason: syntax, an undeclared prefix, an unknown function or number of arguments, an unknown variable or type, and what checkr does not support. The reason names the part of the expression.
- Unit tests with inline expressions, among them the malformed ones of the research note's test sets, such as `3 cast as "3" ?` and `((7>=6)`. These may test the module itself, because nothing uses it through `Checkr.validate` yet.

## Acceptance Criteria

- Every expression in `Assert.testSet`, `assert.testSet`, `assertion.testSet`, `CTA.testSet`, `typeAlternatives.testSet` and `typeAlternativesMixed.testSet` compiles, or is in the outcome with the reason. An expression that the suite calls invalid gives an error.
- `a - b`, `a-b`, `* * *`, `if` as an element name and `(: a (: nested :) comment :)` are read as XPath 2.0 says.
- The outcome has the growth of the JavaScript in `dist`.

## Out of Scope

- Evaluation: CK-071. `xpathDefaultNamespace` in the schema: CK-065, or this line's later briefs, whichever comes first.
- `treat as`, schema element and attribute tests with a type of the user's schema: only when a test needs it.

## Risks

- `maintainability` calls exports that nothing uses dead code. If that blocks this brief on its own, do CK-071 in the same change and say so.
- XPath has no reserved words: whether `div` or `*` is an operator depends on what came before it.

## Dependencies

CK-060.

## Verification

- `npx vitest run src/lib`
- `node scripts/agent-check.mjs lint maintainability build test`
- `node scripts/agent-check.mjs auto`

## Decision/Outcome

`compileXPath(expression, context)` in `src/lib/xsd/xpath/compile.ts` gives `{ expression }`, the checked tree of `expression.ts`, or `{ error }` with the reason. It does not
throw for a wrong expression. Nothing in `Checkr` uses it yet. `maintainability` accepts that, because the unit tests import it, so CK-071 is a change of its own.

The six test sets have 374 expressions (counted per use in the schemas that the sets name), and 350 compile. The other 24 are all in schemas that the suite calls invalid, and
each has a wrong expression as the cause. That was measured with a throwaway script. The unit tests have most of the malformed ones.

Two expressions compile although they are in the schemas for invalid XPath. Both schemas are still rejected, for their other expressions:

- `()` in `s3_12si04` is correct XPath 2.0 (production 46).
- `(@type cast as xs:float)='float'` in `s3_12si06` is a type error, not a syntax error. ADR-029 leaves those to the evaluation, so CK-071 has to report it. The
  comment in that schema blames the other expression, with `xs1::double`.

The other expressions in invalid schemas that compile are correct: those schemas are wrong for another reason.

The JavaScript in `dist` grows by 11.5%, from 200,821 to 223,943 characters without source maps.

Left out, each with an error that names it: `treat as`, the axis `namespace`, `document-node()`, `schema-element()`, `schema-attribute()`, types of the user's schema, and the
collation argument of functions such as `contains`. `FUNCTIONS` has exactly the functions that the research note and CK-071 name, and "the parts of dates" are those of `xs:date`,
`xs:dateTime` and `xs:time`, not of durations.

What would surprise you:

- The tree has fewer kinds than the grammar: `xs:date(a)` is a `cast`, `|` is `union`, `a//b` has a step in the middle, and `for $x in a, $y in b` is two bindings.
- The name test `a` is `element(a)`, or `attribute(a)` on the attribute axis. An absent `namespace` in it accepts any, and an empty one means no namespace.
- A variable with a namespace is called `{namespace}local` in the tree and in `StaticContext.variables`.
- The caller resolves `##targetNamespace` and the like, and a default on `xs:schema`, before it sets `elementNamespace`. That also applies to type names, as `assert-simple003` needs.
- `.` compiles everywhere. That it has no value in an `xs:assertion` is an error of the evaluation.
- The tree does not keep the prefixes. `xs:QName('p:a')` and `in-scope-prefixes` need them from the caller again.
