# Backlog ledger

Status: `todo` / `in_progress` / `blocked` / `done` / `dropped`. Update together with the brief's frontmatter.

| id | title | status | priority |
|----|-------|--------|----------|
| CK-001 | Remove remnants of superseded ADRs | done | P2 |
| CK-002 | Make the benchmark script run again | done | P3 |
| CK-003 | Install the maintainability ratchet | done | P2 |
| CK-004 | Check element values with the shared built-in type rules | done | P1 |
| CK-005 | Split validateType into focused functions | done | P2 |
| CK-006 | Stop an attribute's inline simpleType from applying to its element | done | P1 |
| CK-007 | Validate nested elements against their inline simpleType | done | P1 |
| CK-008 | Validate nested elements against their full inline complexType | done | P1 |
| CK-009 | Run checkr against the W3C XSD test suite | done | P2 |
| CK-010 | Make identity constraints work in Node.js | done | P1 |
| CK-011 | Translate XSD patterns to JavaScript regular expressions | done | P1 |
| CK-012 | Keep every facet of a named simple type on elements | done | P1 |
| CK-013 | Decide whether checkr validates schemas | done | P2 |
| CK-014 | Check attributes against their named simple type | done | P1 |
| CK-015 | Validate every alternative of a choice | done | P1 |
| CK-016 | Remove the baselined dead code | done | P3 |
| CK-017 | Check the list items and union members of attributes | done | P2 |
| CK-018 | Keep the occurrence of elements inside a group | done | P1 |
| CK-019 | Keep an xs:choice inside a group a choice | done | P1 |
| CK-020 | Validate a repeated or optional xs:sequence as a unit | done | P1 |
| CK-021 | Validate a repeated or optional group reference as a unit | done | P1 |
| CK-022 | Apply the field rules of identity constraints | done | P1 |
| CK-023 | Apply identity constraints on local elements and from descendants | done | P1 |
| CK-024 | Compare identity constraint values by type | done | P2 |
| CK-025 | Read the attributes of an xs:complexContent restriction in full | done | P1 |
| CK-026 | Accept every valid value of a built-in type | done | P1 |
| CK-027 | Check xsi:type against a declared simple type | done | P1 |
| CK-028 | Recognise built-in types under any prefix | done | P1 |
| CK-029 | Treat what is nested in a choice as an alternative of it | done | P1 |
| CK-030 | Use xsi:type for values, IDs and identity constraints | done | P2 |
| CK-031 | Reject a field that selects an element without a simple type | done | P2 |
| CK-032 | Keep default, fixed and nillable under xsi:type | done | P1 |
| CK-033 | Check the value of an empty attribute | done | P1 |
| CK-034 | Look for what a ref names in the target namespace | done | P1 |
| CK-035 | Keep the xs:anyAttribute of an attribute group | done | P1 |
| CK-036 | Accept mixed content in an element of any type | done | P1 |
| CK-037 | Validate an optional xs:all as a unit | done | P2 |
| CK-038 | Accept an element name that a type declares more than once | done | P1 |
| CK-039 | Match substitution group members by namespace | done | P2 |
| CK-040 | Apply the namespace and processContents of an xs:any | done | P1 |
| CK-041 | Normalise whitespace of a union by its member type | done | P2 |
| CK-042 | Reject a schema with missing references or duplicate names | done | P1 |
| CK-043 | Reject a schema with a wrong structure | done | P1 |
| CK-044 | Reject a schema with an invalid pattern | done | P2 |
| CK-045 | Reject a schema with facets that do not fit | done | P2 |
| CK-046 | Reject a schema with an invalid derivation or default value | done | P2 |
| CK-047 | Reject a schema with an ambiguous content model | done | P2 |
| CK-048 | Reject a schema with an invalid restriction of a content model | done | P3 |
| CK-049 | Reject a schema with an invalid identity constraint or notation | done | P3 |
| CK-050 | Apply range facets to dates, times and durations | done | P1 |
| CK-051 | Validate documents against the model of the schema checks | done | P1 |
| CK-052 | Apply the remaining lexical rules of built-in types and patterns | done | P2 |
| CK-053 | Add the last schema checks, and notQName and notNamespace | done | P3 |
| CK-054 | List the W3C tests that cannot pass, with the reason | done | P3 |
| CK-055 | Decide in one place what is not loaded | done | P2 |
| CK-056 | Combine the block of an element and its type in one place | done | P2 |
| CK-057 | Let Schema answer questions about attributes | done | P3 |
| CK-058 | Benchmark on real-world schemas | done | P2 |
| CK-059 | Reuse the parsed schema between calls | todo | P2 |
| CK-060 | Add the xsdVersion option and measure XSD 1.1 | done | P1 |
| CK-061 | Add the simple types and facets of XSD 1.1 | done | P1 |
| CK-062 | Apply the pattern dialect of XSD 1.1 | done | P3 |
| CK-063 | Apply the rules for xs:ID and xs:ENTITY of XSD 1.1 | done | P2 |
| CK-064 | Add the declarations of XSD 1.1 for attributes and elements | done | P2 |
| CK-065 | Apply identity constraints by XSD 1.1 | done | P2 |
| CK-066 | Let an element win from a wildcard, as in XSD 1.1 | done | P2 |
| CK-067 | Support xs:all as in XSD 1.1 | done | P1 |
| CK-068 | Support open content | done | P2 |
| CK-069 | Compare a restriction with its base by the rule of XSD 1.1 | done | P3 |
| CK-070 | Compile XPath 2.0 expressions | done | P1 |
| CK-071 | Evaluate XPath 2.0 expressions on typed values | done | P1 |
| CK-072 | Support xs:assert and xs:assertion | done | P1 |
| CK-073 | Support xs:alternative and inheritable attributes | done | P2 |
| CK-074 | Decide whether callers can pass several schema documents | done | P3 |
| CK-075 | Account for the last W3C tests and state the conformance | todo | P3 |
| CK-076 | Take schema documents from the caller, and support xs:import | done | P1 |
| CK-077 | Support xs:include | done | P1 |
| CK-078 | Support xs:redefine | todo | P2 |
| CK-079 | Support xs:override | todo | P2 |
