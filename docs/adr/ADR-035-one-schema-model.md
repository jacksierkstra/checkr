# ADR-035: Validate on one model of the schema

**Status:** Accepted
Supersedes [ADR-003](./ADR-003-pipeline-xsd-parsing.md), [ADR-004](./ADR-004-pipeline-validation.md) and
[ADR-006](./ADR-006-modular-type-resolver.md).

---

## Context

There were two models of a schema:

- `XSDSchema`, for the validator. A pipeline of parsing steps filled it, and the resolvers expanded every type in place.
- The model of the schema checks ([ADR-034](./ADR-034-schema-validation.md)): the nodes of the schema document, with classes that
  look up what a name refers to when it is asked for.

Expanding loses information. A named item or member type was not checked, the patterns of a base type disappeared, `block` of a
type was unknown, and the validator counted children by name because the particles were no longer in order. A schema that
contains itself could not be expanded at all: it gave a `PARSE_ERROR`. Of the 222 W3C tests that failed after CK-050, 162 had
such a cause. The model of the checks has none of these gaps.

---

## Decision

The validator uses the model of the schema checks. `XSDSchema`, the two pipelines and the resolvers are removed.

- `XSDParserImpl` turns the text of a schema into a `Schema` (`src/lib/xsd/schema.ts`). It throws a `SchemaInvalidError` when a check
  fails, so the validator can rely on a correct schema.
- A `Schema` answers questions about one declaration or type, and remembers the answer. Nothing is expanded, so a type may
  contain itself.
- `DocumentValidator` walks the document once. It gives each element the declaration of the particle that it matched, and records
  its type and value. Identity constraints, `xs:ID` and `xs:IDREF` read those records.
- `matchContent` matches the children with the particles in order. It tracks every place where a part can end, so it does not
  need to go back. Only when the children do not fit does `contentErrors` count them, to say what is wrong.
- An element and an attribute use the same check of a simple value, `faultsOf`.

---

## Consequences

- **Positive:** A rule of XSD is written once, for the schema and for the document.
- **Positive:** Recursive schemas work, and most entries under "Known Limitations" in `docs/type-system.md` disappear.
- **Positive:** Less code, and less work per call.
- **Negative:** Breaking: documents that passed by mistake are now rejected.
- **Negative:** The error codes of a content model that does not fit can differ in number: one mistake used to give up to three
  errors.
- **Negative:** Tests of the steps and resolvers go with them. Behaviour is tested through `Checkr.validate`.
