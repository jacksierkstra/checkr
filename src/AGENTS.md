# src — library rules

Root rules: `../AGENTS.md`. Adding an XSD feature: follow `docs/adding-an-xsd-feature.md` step by step.

## Error handling contract

`ValidatorImpl.validate` returns errors as values and lets bugs surface:

- **Parse errors** (malformed XML or XSD) are caught and returned with `code: "PARSE_ERROR"`. Callers
  never need a `try/catch` for bad input.
- **Schema mistakes** (`src/lib/xsd/checks/`) return one `code: "SCHEMA_INVALID"` error each (ADR-034). A check
  returns `ValidationError[]`; only `XSDParserImpl` throws them, as a `SchemaInvalidError`.
- **Programmer errors** (a `TypeError`, an unexpected `null` in the validator) are never caught.
  Swallowing them would hide a library bug behind `valid: false`.

Validation code:

- Return `ValidationError[]` (empty means no errors). Never throw, never return `string[]`, never log.
- On an unexpected node type, null reference or malformed attribute: return `[]`, or a descriptive
  `ValidationError`. Do not invent another strategy.
- Set a stable `code` from `ValidationErrorCode`, and `element`, `expected` and `actual` where they
  apply. `message` is for humans and may change.

Do not add retry logic or Promise rejection handling around the public `validate` method.

## DOM querying

Query by XSD namespace URI and local name. For a node's own children, use the helpers in
`src/lib/xsd/utils/nodes.ts`: `getElementsByTagNameNS` also returns deeper descendants.

Never add a `getElementsByTagName("xs:sequence")` fallback: the prefix is the author's choice, and the
fallback can match unrelated elements. Use the global DOM types (`Element`, `Document`); they need no import.

## Structure

- **Imports:** `@lib/*` maps to `src/lib/*`, with a `.js` suffix (`@lib/xsd/schema.js`). No deep relative
  paths.
- **Types:** the public types and their codes live only in `src/lib/types/validation.ts`.
- **One model of a schema (ADR-035).** `Schema` and the checks read the nodes of the schema document through `Definitions`,
  `SimpleTypes`, `AttributeUses`, `Substitutions` and `Assertions`. Never copy or expand a declaration: a type may contain itself.
- **A rule is written once.** The checks of a schema and the validation of a document share `faultsOf` for a value and
  `contentModelOf` for the content.
- **One walk.** `DocumentValidator` records what each element is in `Assessments`. What needs the whole document, such as an
  `xs:key` or an `xs:IDREF`, reads those records and does not look up types again.

## Tests

- Co-locate `yourFeature.test.ts` with `yourFeature.ts`. Use inline XML/XSD strings: no fixture files, no
  file I/O.
- Test through `Checkr.validate`, unless a function is hard to reach that way.
- Assert on `error.code`, never on `error.message`.
- The environment is `jsdom` under Vitest, so tests exercise the native `DOMParser` path. Do not change it.
