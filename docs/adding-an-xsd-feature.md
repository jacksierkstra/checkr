# How to add support for a new XSD feature

There is one model of a schema, and nothing is expanded or copied ([ADR-035](./adr/ADR-035-one-schema-model.md)). Follow these steps in order.

**1. Allow it in the schema** (`src/lib/xsd/checks/shapes.ts`)
The table lists each XSD element with its attributes and children. What is not in it is `SCHEMA_INVALID`.

**2. Read it where it belongs** (`src/lib/xsd/checks/`)

| The feature is about | Module |
| --- | --- |
| What a name refers to, or what a type derives from | `definitions.ts` |
| A simple type: facets, lists, unions | `SimpleTypes` in `facets.ts` builds the type, `faultsOf` in `simpleType.ts` checks a value |
| An XPath expression | `assertions.ts` |
| The types that an element chooses from | `alternatives.ts` |
| The attributes of a type | `attributeUses.ts` |
| Child elements and `xs:any` | `particles.ts` |
| Substitution groups | `substitutions.ts` |

Each reads the schema document when asked, and remembers the answer, but `Assertions` compiles every expression at once. A name can be missing because its schema is not loaded
(ADR-009): the result is then `undefined`, and nothing is checked.

**3. Check the schema**
Write a function that returns a `ValidationError[]` with the code `SCHEMA_INVALID`, and call it from `XSDParserImpl` (`src/lib/xsd/parser.ts`). The
order there matters: later checks rely on the earlier ones.

**4. Check the document** (`src/lib/validator/`)
The validator asks `Schema` (`src/lib/xsd/schema.ts`), which keeps the classes of step 2 private. Answer a new question there
instead of reading the schema document in the validator.
A new facet or type needs nothing here, unless it adds a `kind` to `ValueFault`: give that a code in `CODES` of `documentValidator.ts` and `attributes.ts`.
`faultsOf` covers elements and attributes. For the rest, see
[how a document is validated](./type-system.md#how-a-document-is-validated). Use a `code` from `ValidationErrorCode`, and set `element`,
`expected` and `actual` where they apply.

**5. Write tests**
Place `yourFeature.test.ts` next to the module, and test through `Checkr.validate` with inline XML and XSD.
Then run the W3C suite: `node scripts/agent-check.mjs conformance`.

**6. List it**
Add it to [the supported features](./xsd-support.md).
