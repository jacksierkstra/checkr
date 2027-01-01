# ADR-028: XSD 1.1 Support Strategy

**Status:** Accepted  
**Superseded for xs:override by:** [ADR-036](./ADR-036-schemas-from-the-caller.md)

---

## Context

XSD 1.1 (W3C Recommendation, 2012) succeeds XSD 1.0. It adds assertions, conditional types, open content, a freer `xs:all`, and new types and
facets. It is not purely additive: a schema or document can be valid in one version and invalid in the other. In the W3C suite, 78 tests with one
schema document have a different result per version. For example, 1.1 accepts the year 0000 and an element next to a wildcard that also matches it, and
forbids a union that contains itself.

checkr supports 1.0. Measured against the 1.1 results of the suite, 1,264 of 40,074 tests fail ([research](../research/xsd-11.md)).

---

## Decision

Decided by the owner on 2026-12-31.

- **The caller chooses the version:** `new Checkr({ xsdVersion: "1.1" })`. The default is `"1.0"`, and 1.0 results do not change.
- **No detection.** `vc:minVersion="1.1"` on a schema only tells an older processor to skip it. If it switched the version, a schema would change what
  is valid without a change in the code that uses it.
- **One model.** Both versions use the model of [ADR-035](./ADR-035-one-schema-model.md). A rule that differs asks for the version where it is applied; there
  is no second parser or validator.
- **No silent gaps.** What 1.1 has and checkr does not support yet is `SCHEMA_INVALID`, as it is in 1.0 mode.
- **One schema document.** `xs:override` needs several, like `xs:include`. It follows [ADR-009](./ADR-009-deferred-xsd-features.md): not loaded, and what it may
  declare is not checked. CK-074 looks at this limit again.
- XPath: [ADR-029](./ADR-029-xpath-evaluation.md).

---

## Consequences

- **Positive:** Nothing changes for who does not ask for 1.1, so each step can be released as a feature.
- **Positive:** The W3C suite measures both versions, each with its own baseline.
- **Negative:** Tests and schema checks have to cover two versions for as long as 1.0 stays.
- **Negative:** Who needs 1.1 must know it. The error for a 1.1 construct in 1.0 mode should name the option.
- **Negative:** Without several schema documents checkr does not conform fully to XSD 1.1, as it does not to 1.0.
- **Follow-up:** CK-060 to CK-075.
