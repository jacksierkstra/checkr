---
id: CK-070
title: Compile XPath 2.0 expressions
area: xsd
priority: P1
status: todo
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
