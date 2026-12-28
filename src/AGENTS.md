# src — library rules

Root rules: `../AGENTS.md`. Adding an XSD feature: follow `docs/adding-an-xsd-feature.md` step by step.

## Error handling contract

`ValidatorImpl.validate` returns errors as values and lets bugs surface:

- **Parse errors** (malformed XML or XSD) are caught and returned with `code: "PARSE_ERROR"`. Callers
  never need a `try/catch` for bad input.
- **Schema mistakes** (`src/lib/xsd/checks/`) return one `code: "SCHEMA_INVALID"` error each (ADR-034). A check
  returns `ValidationError[]`; only `XSDPipelineParserImpl` throws them, as a `SchemaInvalidError`.
- **Programmer errors** (a `TypeError`, an unexpected `null` in a step or resolver) are never caught.
  Swallowing them would hide a library bug behind `valid: false`.

Validation steps and resolvers:

- Return `ValidationError[]` (empty means no errors). Never throw, never return `string[]`, never log.
- On an unexpected node type, null reference or malformed attribute: return `[]`, or a descriptive
  `ValidationError`. Do not invent another strategy.
- Set a stable `code` from `ValidationErrorCode`, and `element`, `expected` and `actual` where they
  apply. `message` is for humans and may change.

Do not add retry logic or Promise rejection handling around the public `validate` method.

## DOM querying

Query by XSD namespace URI and local name. For a node's own children, use the helpers in
`src/lib/xsd/pipeline/steps/ownNodes.ts`: `getElementsByTagNameNS` also returns deeper descendants.

Never add a `getElementsByTagName("xs:sequence")` fallback: the prefix is the author's choice, and the
fallback can match unrelated elements. To check one element's identity, follow
`ParseNestedElementsStep.isXsdElement()`. Use the global DOM types (`Element`, `Document`); they need no import.

## Structure

- **Imports:** `@lib/*` maps to `src/lib/*`, with a `.js` suffix (`@lib/types/xsd.js`). No deep relative
  paths.
- **Types:** shared interfaces live only in `src/lib/types/` (`xsd.ts`, `xml.ts`, `validation.ts`).
- **Pipeline steps return partials.** A `PipelineStep` returns only the fields it owns.
  `ElementAssembler.mergePartialElements` spreads the results, so the last writer of a scalar wins and a
  second writer of an array field (`children`, `attributes`, `enumeration`) silently discards the first.
  Each array field is owned by exactly one step.
- **Resolver modules are interface-backed.** Define the interface in
  `src/lib/xsd/resolvers/modules/interfaces.ts` first, then implement it, so
  `ModularTypeReferenceResolver` stays decoupled from implementations.

## Tests

- Co-locate `yourFeature.test.ts` with `yourFeature.ts`. Use inline XML/XSD strings: no fixture files, no
  file I/O.
- Assert on `error.code`, never on `error.message`.
- The environment is `jsdom` under Vitest, so tests exercise the native `DOMParser` path. Do not change it.
