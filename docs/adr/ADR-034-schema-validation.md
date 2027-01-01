# ADR-034: Validate schemas in full

**Status:** Accepted

---

## Context

Checkr assumes that the schema is correct. A mistake in it usually makes validation weaker, without a message. Today:

| Mistake in the schema | Result |
| --- | --- |
| `type="xs:integr"`, `type="Unknwn"` or an unknown `base` | The value is not checked: the document is valid |
| `ref` to an element that does not exist | The document is valid |
| Two types with the same name | One of them is used |
| `maxOccurs="many"` | Three elements are accepted |
| `minOccur="0"` | Ignored: the element is reported as missing |
| Pattern `[a` | `PATTERN_MISMATCH` on every value |

The W3C suite has 3,133 tests with an invalid schema that checkr accepts. That is three quarters of the 4,205 tests it
fails.

---

## Options

Option B was measured on 2026-12-28 with a throwaway prototype that ran over the W3C suite and was not kept.

| | A. No checks, and say so | B. Common mistakes | C. Full schema validity |
| --- | --- | --- | --- |
| W3C tests fixed | 0. The 3,133 move out of the pass rate | About 936 of 3,133 (30%) | Up to 3,133 |
| Code | None | The prototype is 8 kB; `dist` has 464 kB of JavaScript | Not measured. Needs rules that do not exist yet, such as particle restriction, ambiguous content models and facet restriction |
| Time per call, average W3C schema | None | At most 0.05 ms, on top of 0.10 ms | Not measured |
| Risk | Users keep getting "valid" from a broken schema | Schemas that work today are rejected | The same, more often, and also for mistakes that do no harm |

What B covers. A schema can have more than one kind of mistake:

| Check | W3C tests fixed |
| --- | --- |
| Structure: unknown or misplaced elements and attributes, a missing name, a wrong value for an attribute such as `use` | 522 |
| Patterns that cannot be run | 343 |
| References to a type, element, attribute, group or key that does not exist | 83 |
| Two declarations with the same name | 27 |

What C adds, by the test set of the 2,197 tests that B leaves:

| Test set | W3C tests |
| --- | --- |
| Data types: facets that do not fit the base type or each other, and invalid facet values | 752 |
| Patterns that run, but that XSD does not allow | 278 |
| Particles: restriction of a content model | 251 |
| The rest: order of children, `id`, `final` and `block`, derivation, default values, ambiguous content, wildcards, identity constraints | 916 |

The prototype also rejected 24 of the 10,369 schemas that the suite calls valid. Some of these are flaws in the prototype.
Five have a reference to something missing. The suite contradicts itself there: the Saxonica tests accept such a schema
as long as no document needs the reference, the Microsoft tests reject it.

---

## Decision

Option C: checkr rejects every schema that XSD 1.0 calls invalid, within the limits of
[ADR-009](./ADR-009-deferred-xsd-features.md). It is built in steps, and each step can be released on its own.

- The checks belong to the XSD parser (`XSDPipelineParserImpl`). Those on the text of the schema run before it is parsed.
  Rules on content models need the particles in document order, which `XSDSchema` does not keep: they get their own model.
- Each mistake is a `ValidationError` with the new code `SCHEMA_INVALID`. The result is `valid: false`, and the document is
  not validated. `validate()` does not throw, in line with [ADR-018](./ADR-018-throw-on-programmer-errors.md). A new code
  is additive ([ADR-020](./ADR-020-structured-validation-errors.md)).
- The checks are always on. An option to turn them off would keep the silent failures for those who do not know it.
- A reference to something missing is always an error, because it is nearly always a typo. A reference into a namespace that
  needs an `xs:import` is not: checkr does not load it (ADR-009).
- One exception to that, decided by the owner on 2027-01-01: `defaultAttributes` of XSD 1.1 is an error when it names a group in a namespace
  without an `xs:import`, as Structures 1.1, 3.17.6.2 says. It is new, so no schema that checkr accepted before breaks on it.
- One exception to XSD 1.0, decided by the owner on 2026-12-28: an element that is optional or repeated may restrict a group that
  is optional or repeated, such as `a?` for `(a | b)?`. The letter of XSD 1.0 forbids it, although the base allows the same
  content. The W3C suite contradicts itself: it calls one such schema valid (`particlesZ001`) and four invalid
  (`particlesHa161`, `particlesK006`, `particlesV020`, `elemZ026`). XSD 1.1 allows it.

---

## Consequences

- **Positive:** A mistake in a schema gives a message instead of a document that is wrongly valid.
- **Positive:** Later steps can rely on a schema that is correct.
- **Negative:** Breaking change in every step: schemas that work today are rejected, also for mistakes that do no harm. Each
  step is released with a `!`.
- **Negative:** Much more code, in a library that is meant to be lightweight. Each step reports what it adds to `dist`.
- **Negative:** The schema is checked on every call of `validate()`, as it is parsed on every call. Each step reports the
  effect on the benchmark.
- **Negative:** The W3C tests that accept a missing reference newly fail: five schemas, and the seven documents that
  use them. The owner approved adding those twelve to the baseline.
- **Follow-up:** CK-042 to CK-049.
