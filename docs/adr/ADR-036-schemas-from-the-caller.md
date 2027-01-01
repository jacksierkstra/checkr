# ADR-036: Take further schema documents from the caller

**Status:** Accepted
Supersedes [ADR-009](./ADR-009-deferred-xsd-features.md) for `xs:import`, `xs:include` and `xs:redefine`, and [ADR-028](./ADR-028-xsd-11-support.md) for `xs:override`.

---

## Context

The goal is full W3C conformance for XSD 1.0 and 1.1. That needs schemas that are split over documents. ADR-009 left them out for two reasons: a half-finished
`xs:import` gives wrong results without a message, and loading from files or networks does not belong in a pure library.

The second reason falls away when the caller supplies the text. The first still holds: that is what happens today, because checkr ignores a document that it does
not load. In the W3C suite (commit `7bc3365c`):

| Tests that need several schema documents | XSD 1.0 | XSD 1.1 |
| --- | --- | --- |
| Run, if the runner did not skip them | 1,308 | 1,522 |
| Right verdict today, from the first document alone | 1,184 | 1,248 |
| Wrong verdict | 124 | 274 |

---

## Options

| | Resolver function | Map of documents | Array in `validate()` |
| --- | --- | --- | --- |
| Caller | Gives a function that returns a text for a location | Lists every document up front | Passes `[main, types]` |
| Two documents of one namespace | By location | By location | Cannot be told apart |
| Files that are not needed | Never asked for | Must be listed | Must be passed |

---

## Decision

Decided by the owner on 2026-12-31.

```ts
new Checkr({ resolveSchema: ({ location, base, namespace }) => string | undefined })
```

- **checkr never reads a file or network itself.** It calls `resolveSchema` for each `xs:import`, `xs:include`, `xs:redefine` and `xs:override`, and gets the text.
- `location` is the `schemaLocation`, resolved against the location of the document that names it. `base` is that location, and is undefined for the schema that was
  passed to `validate()`. `namespace` is that of an `xs:import`. An `xs:import` without a `schemaLocation` is asked for as well, without a `location`.
- **It is synchronous**, because `validate()` is. A caller that has to wait loads the texts first. Returning a Promise is a programmer error and throws (ADR-018), and so
  does an error that the function throws itself.
- **Without `resolveSchema` nothing changes:** these elements are skipped, and what they may declare is not checked.
- **With it, a document that is not supplied** is allowed, as the specification says (Structures 1.1, 4.2.3, 4.2.5 and 4.2.6.2), and names that are not found in that
  namespace are not checked. Only an `xs:redefine` that redefines something needs its document (Structures 1.1, 4.2.4): without it that is `SCHEMA_INVALID`. At first
  a missing `xs:include` or `xs:override` was an error as well. The owner decided on 2027-01-02 to follow the specification. A caller that wants an error throws one.
- **A document is recognised by its text and target namespace**, not by its location. So a circle of documents ends, and one document by two paths counts once.
- **`xsi:schemaLocation` is not followed.** The specification leaves that to the processor, and a document should not choose the schema that judges it.
- The nodes of all documents form one `Schema` ([ADR-035](./ADR-035-one-schema-model.md)). Defaults such as `elementFormDefault` and `blockDefault` stay those of the document in which
  a node is written. What an `xs:override` puts in place of a declaration gets those of the document that had it (Structures 1.1, 4.2.5).

---

## Consequences

- **Positive:** Published schemas that are split over files can be validated in full, in Node.js and browsers.
- **Positive:** Additive: one option, no new export (ADR-021).
- **Negative:** A caller has to write a function, also for the simple case. The README needs an example for files and one for a lookup table.
- **Negative:** Without the option, a split schema still hides what is not checked.
- **Negative:** Much of the code assumes one target namespace and one root. That has to go first.
- **Neutral:** "Full" conformance has a limit: some W3C tests contradict the specification or each other. They stay listed, with a reason, in
  `scripts/conformance/unreachable.json`.
- **Follow-up:** CK-076 to CK-079.
