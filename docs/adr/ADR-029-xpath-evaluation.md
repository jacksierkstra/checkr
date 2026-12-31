# ADR-029: XPath Evaluation Integration

**Status:** Accepted
**Related:** [ADR-028](./ADR-028-xsd-11-support.md), [ADR-030](./ADR-030-schematron-support.md) (Schematron)

---

## Context

`xs:assert`, `xs:assertion` and `xs:alternative` of XSD 1.1 hold XPath 2.0 expressions. In the W3C suite 423 failing tests need them. An assertion sees the
types of the schema: `@min le @max` compares numbers when the attributes are numbers.

- `document.evaluate` is XPath 1.0, and plain Node.js does not have it: checkr uses xmldom there, which has no `evaluate` (CK-010).
- XPath 1.0 has no `every`, `if`, `eq`, `castable as` or typed values, which many assertions use.
- Existing engines are a new runtime dependency, and none that was looked at documents a way to give nodes the types of a schema
  ([comparison](../research/xsd-11.md#engines)).

---

## Decision

Decided by the owner on 2026-12-31.

- checkr gets **its own engine for a subset of XPath 2.0**, without a new dependency. It covers what the W3C suite uses, and at least the subset that
  Structures 1.1, 3.12.6 requires for `xs:alternative`.
- It lives in the `xsd` layer, because the schema checks compile expressions and simple types evaluate them. The validator gives it the nodes and types.
- It compares and checks values with the code that validation uses, so that a value means the same in a facet and in an assertion.
- An expression is compiled once, when the schema is checked. A syntax error is `SCHEMA_INVALID`. So is an unknown function, or syntax that checkr does not
  support; the message says which. Nothing is skipped silently.
- An error during evaluation, a type error included, makes the assertion fail. The specification leaves the moment for type errors to the
  implementation.

---

## Consequences

- **Positive:** No new dependency, and the same behaviour in Node.js and browsers.
- **Positive:** Typed comparison follows the schema, which a separate engine could not do without a second copy of the type rules.
- **Negative:** A lot of code to write and maintain in a library that is meant to be small. Each brief reports what it adds to `dist`.
- **Negative:** A valid XPath 2.0 expression outside the subset is rejected. `docs/xsd-support.md` lists what is supported.
- **Neutral:** Identity constraints keep their own small evaluator: their subset is much smaller, and selects nodes for other purposes.
