# Checkr Type System Documentation

This document provides detailed information about the enhanced type system implemented in the Checkr XML validation library.

## Overview

The type system in Checkr supports rich type references, inheritance through extensions, and restrictions with facets. This allows for validating complex XML structures defined in XSD schemas.

## Type References

Type references allow elements to utilize type definitions from elsewhere in the schema. The type reference resolver handles:

- Simple type references (`type="xs:string"`)
- Complex type references (`type="CustomType"`)
- Namespaced type references (`type="ns1:CustomType"`)

A name is a built-in type when its prefix is bound to the XSD namespace where the name is written, whatever the prefix.
`normalizeBuiltinNames` rewrites those names to `xs:` right after parsing, so the rest of the code only sees `xs:`.

### How Type Resolution Works

1. When an element has a `type` attribute, the resolver looks up the referenced type in:
   - The global types registry
   - The global elements registry (for element types)

2. When a match is found, the element is enriched with all properties from the type definition, such as:
   - Children elements
   - Attributes
   - Constraints (pattern, enumeration, etc.)
   - Choices

3. Type resolution happens recursively for nested elements as well

## Type Inheritance

### Extension (`xs:extension`)

Extensions allow types to inherit from base types and add new content. For example:

```xml
<xs:complexType name="EmployeeType">
  <xs:complexContent>
    <xs:extension base="PersonType">
      <xs:sequence>
        <xs:element name="employeeID" type="xs:string"/>
      </xs:sequence>
      <xs:attribute name="department" type="xs:string"/>
    </xs:extension>
  </xs:complexContent>
</xs:complexType>
```

In this example, `EmployeeType` inherits all properties from `PersonType` and adds an `employeeID` element and a `department` attribute.

#### Extension Resolution

When resolving extensions, Checkr:

1. Resolves the base type
2. Merges the base type's properties with the extending type's properties
3. Resolves further nested extensions recursively

### Restriction (`xs:restriction`)

Restrictions allow for creating new types by adding constraints to a base type. For example:

```xml
<xs:simpleType name="AgeType">
  <xs:restriction base="xs:integer">
    <xs:minInclusive value="0"/>
    <xs:maxInclusive value="120"/>
  </xs:restriction>
</xs:simpleType>
```

#### Supported Restriction Facets

- **String facets**:
  - `xs:pattern` - Regular expression in the XSD dialect; it matches the whole value, so `^` and `$` are plain characters
  - `xs:enumeration` - List of allowed values
  - `xs:minLength` - Minimum string length
  - `xs:maxLength` - Maximum string length
  - `xs:length` - Exact string length
  - `xs:whiteSpace` - Whitespace normalisation (`preserve`, `replace`, `collapse`)

- **Numeric facets**:
  - `xs:minInclusive` - Minimum value (inclusive)
  - `xs:maxInclusive` - Maximum value (inclusive)
  - `xs:minExclusive` - Minimum value (exclusive)
  - `xs:maxExclusive` - Maximum value (exclusive)
  - `xs:totalDigits` - Maximum total significant digits
  - `xs:fractionDigits` - Maximum digits after the decimal point

### Whitespace and empty elements

Whitespace is normalised before the value and its facets are checked, on elements and attributes alike: by the
`xs:whiteSpace` facet, else by the built-in type. In a union the first member type that accepts the value decides. `xs:string` keeps it,
`xs:normalizedString` replaces, every other type collapses. So `" a "` does not fit an `xs:string` with the enumeration value `a`.

An empty element with a `default` or `fixed` has that value. A `fixed` value is compared after normalising.

## Type substitution (`xsi:type`)

The type that a document names in `xsi:type` must be the declared type or derive from it, in any number of steps;
every type derives from `xs:anyType`, every simple type from `xs:anySimpleType`. Otherwise the element gets
`TYPE_MISMATCH`, or `DERIVATION_BLOCKED` when a step is blocked. A member type of a union without facets derives from
the union; nothing derives from a type that an element declares in place. The prefix is resolved in the document, so
`xs:int` there needs an `xmlns:xs`. `resolveXsiType` is the only place that reads `xsi:type`: the checks of a node,
of IDs and of identity constraints all use the declaration it gives. `derivation` on a named type holds its base.
`declaredType` on an element holds the named simple type, because resolution replaces `type` by its built-in base.
The declaration keeps deciding `default`, `fixed` and `nillable`; the named type decides the rest.

## Performance Optimization

The type reference resolver includes several optimizations:

1. **Caching** - Resolved types are cached to avoid redundant resolution
2. **Namespacing** - Efficient namespace resolution with minimal overhead
3. **Lazy Resolution** - Types are only resolved when needed during validation

## Error Handling

These things happen to a schema before it is parsed. Each mistake is a `SCHEMA_INVALID` error, and the document is then not validated.
From step 4 on, a step only runs when the ones before it found nothing, because it relies on that.

1. `removeExcludedNodes` leaves out the elements that `vc:` attributes keep from an XSD 1.0 processor.
2. `checkStructure` compares each element with its row in the table of `src/lib/xsd/checks/shapes.ts`: its attributes, their
   values, its children, and what may not be combined. A pattern must follow Datatypes 1.0, appendix F
   (`src/lib/xsd/utils/xsdPattern.ts`), but a backslash before any character that is no letter or digit is accepted.
3. `checkNames` finds each reference to something that does not exist, and each name that is declared twice. A reference into a
   namespace that needs an `xs:import` is not an error, nor is one that an `xs:include` or `xs:redefine` in the schema may
   resolve: those are not loaded (ADR-009). Resolution skips such a reference, so what it refers to is not checked.
4. `checkCycles` finds each type that derives from itself, each circular substitution group, and each group or attribute group that
   contains itself with no element in between. A union may contain itself.
5. `checkIdentityConstraints` finds an `xpath` outside the subset of Structures 1.0, 3.11.6, or with a prefix that is not declared,
   and an `xs:keyref` with another number of fields than its key.
6. `checkDerivations` compares each type with its base (Structures 1.0, 3.4.6 and 3.14.6): the kind of base, `final` and
   `finalDefault`, a list of lists, and simple, mixed or empty content. The type of a member of a substitution group must derive
   from that of the head. Step 12 compares the content.
7. `checkFacets` compares each facet in a restriction with the base type and with the other
   facets, by the "Constraints on Schema Components" of Datatypes 1.0, 4.3. `src/lib/xsd/checks/simpleType.ts` has the types with
   all that they inherit, and `compareValues` the order of their values. An order that is not certain, such as `P1M` and `P30D`, is no
   error.
8. `checkNotations` finds an `xs:NOTATION` without an enumeration as the type of an element, attribute, list item or simple content,
   and an enumeration of a notation that the schema does not declare.
9. `checkDeclarations` checks each `default` and `fixed` against its type, and that the type of an attribute is simple.
10. `checkAttributes` collects the attributes of each type, with groups and the base type. It finds a name or an `xs:ID` that is
    there twice, a changed `fixed` value, and what a restriction may not have: a new attribute, one that is no longer required, one
    whose type does not derive from that in the base (without a type it is `xs:anySimpleType`), or a wider `xs:anyAttribute`.
11. `checkContentModels` checks the content of each type and named group by Structures 1.0, 3.8.6: no element can match two particles
    (`src/lib/xsd/checks/ambiguity.ts`), elements with one name have one type, and an `xs:all` is the whole content. A member of a
    substitution group counts as an element with its own name, unless `block` closes the group. `contentModelOf`
    (`src/lib/xsd/checks/particles.ts`) gives the particles of a type in document order, with groups expanded and what an extension
    inherits. An `xs:any` with `notNamespace` or `notQName` is not compared.
12. `checkRestrictions` compares the content of a restriction with that of its base, by the table of Structures 1.0, 3.9.6: Particle
    Valid (Restriction). It is looser than the letter of XSD 1.0 in one case: an element may restrict an optional or repeated group
    when it is optional or repeated itself, such as `a?` for `(a | b)?`. See [ADR-034](./adr/ADR-034-schema-validation.md).

Steps 4 to 12 find what a name refers to with `Definitions` (`src/lib/xsd/checks/definitions.ts`). What compares with something that is
not loaded is not checked.

Programmer errors (null dereferences, unexpected types) inside the resolver propagate as thrown exceptions so they surface as stack traces rather than silent `valid: false` results (see [ADR-018](./adr/ADR-018-throw-on-programmer-errors.md)).

## Usage Example

```typescript
import { Checkr } from "@jacksierkstra/checkr";

// XSD with complex type inheritance
const xsd = `
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="person" type="PersonType"/>
  
  <xs:complexType name="PersonType">
    <xs:sequence>
      <xs:element name="name" type="xs:string"/>
      <xs:element name="age" type="AgeType"/>
    </xs:sequence>
  </xs:complexType>
  
  <xs:simpleType name="AgeType">
    <xs:restriction base="xs:integer">
      <xs:minInclusive value="0"/>
      <xs:maxInclusive value="120"/>
    </xs:restriction>
  </xs:simpleType>
</xs:schema>
`;

const xml = `
<person>
  <name>John Doe</name>
  <age>35</age>
</person>
`;

const validator = new Checkr();
const validation = validator.validate(xml, xsd);

// Or, for async call chains:
// const validation = await validator.validateAsync(xml, xsd);

console.log(validation.valid); // true
```

## Implementation Details

### ModularTypeReferenceResolver

The core component of the type system is the `ModularTypeReferenceResolver` class, which handles:

- Parsing qualified type names
- Resolving references within the schema
- Merging type definitions with element definitions
- Handling extension and restriction inheritance

### Pipeline Architecture

The type system is integrated into the validation pipeline architecture:

1. The XSD parser extracts global types and elements
2. The type resolver processes references and inheritance
3. The validator uses the resolved types for validation

## Additional Simple Type Constructs

### List types (`xs:list`)

An element or attribute can have `listItemType` set to an XSD built-in type, and `listItemFacets` when the item type is an inline `xs:simpleType`. The validator splits the value on whitespace and validates each token against the item type. Length facets (`xs:length`, `xs:minLength`, `xs:maxLength`) apply to the token count; `xs:enumeration` and `xs:pattern` apply to the full whitespace-joined value.

### Union types (`xs:union`)

An element or attribute can carry `unionMemberTypes` (a list of named types from `memberTypes=`) or `unionInlineMembers` (anonymous inline `xs:simpleType` children). The validator tries each member in order and passes if any member type accepts the value. `xs:enumeration` and `xs:pattern` on a restriction of the union apply to the value as well.

`varietyFaults` is the one check of items and members. A fault is `TYPE_MISMATCH` on an element, `ATTRIBUTE_INVALID` on an attribute.

### `xs:simpleContent` restriction

When an element uses `xs:simpleContent > xs:restriction`, the facets declared in the restriction (pattern, enumeration, length, range, whiteSpace) are extracted and merged with inherited attributes from the base type. The base is a complex type: XSD does not allow a simple one here.

## Known Limitations

- **Most recursive schemas are rejected** with a `PARSE_ERROR`: an element, type or group that contains itself. Only recursion inside a derived type can be accepted, and there the repeated element is not checked. A global element whose named derived type contains a child of that same type is still rejected. A group that references itself with no element in between is an invalid schema, so it is rejected with `SCHEMA_INVALID`.
- **`xs:element ref` does not work in the extension of a named type.** Correct documents are rejected; in an inline type it works.
- **An `xs:simpleContent` extension of a named type does not check the value.** The attributes of the base are checked. A restriction of a named type checks its pattern, enumeration and length facets, but not its range and digit facets, nor the built-in type.
- **Identity constraints reject some correct documents.** An absent attribute with a `default` counts as missing, so an `xs:key` on it is an error.
- **Identity constraints compare some values as text.** `2026-01-01T00:00:00Z` and `2026-01-01T01:00:00+01:00` count as different, as do two spellings of any other date, time or duration, of a list, or of an `xs:QName`. A list, a union, and a value whose type is not known, such as one that a wildcard accepts, count as an `xs:string`: they never equal a value of another type.
- **Identity constraints follow declared children only.** Those on or below a substitution group member or an element matched by `xs:any` are not checked, and an `xs:keyref` higher up does not find their keys.
- **`xs:anyAttribute` with `processContents="strict"` rejects every undeclared attribute**, also one that the schema declares globally. The default is not strict.
- **Declarations of one name with a different `fixed`, `default` or `nillable` are not always told apart.** Inside one repeated or optional sequence, or one choice, the first of them applies. When one stands in such a group and another next to it, the one next to it applies to the first element.
- **A named type cannot have an attribute `ref` and a local attribute of the same name.** The last one replaces the other, although only the `ref` is in the target namespace. The same goes for a base type and what derives from it.
- **A member of a substitution group without a type does not get the type of its head.** Its value is not checked, and text next to elements is rejected, also when the type of the head allows it.
- **A local element with the name of a head accepts the members of that group**, although only a `ref` to the head may be substituted.
- **More than one `xs:ID` attribute on an element is accepted** when they match an `xs:anyAttribute`.
- **An undeclared element in another namespace is accepted by an `xs:any` with `processContents="strict"`**, because the schema of that namespace is not loaded (ADR-009). In the target namespace it is rejected.
- **An `xs:any` as an alternative of an `xs:choice` is not counted.** An element that only the wildcard accepts is rejected as the choice. In a choice with a nested group, or one that is nested itself, the wildcard makes the choice optional instead.
- **The position of a repeated or optional `xs:sequence` is not checked**, nor that of an `xs:choice` or a repeated or optional reference to a sequence group, unless it is nested in such a sequence. Their elements may stand before, after or between their neighbours. The order inside such a sequence is checked. An element that also fits a neighbour can count for either, so some incomplete documents are accepted.
- **The elements that an `xs:all` declares with `ref` must stand in the order of the schema.** Correct documents with another order are rejected. Elements declared in place may stand in any order.
- **A named list item type or union member type is not checked.** Any value is accepted, and a union trims it whatever the `xs:whiteSpace` of that member is. The same goes for an inline union member that is a list or union itself.
- **`xsi:type` is not checked in full.** The namespace of a type of the schema is ignored: only its local name counts. A member of a union inside a declared union is rejected. The attributes of a named type with `xs:simpleContent`, and its facets when that is a restriction, are not checked.
- **An ambiguous content model with a group that repeats a fixed number of times is not always found**, when the length of a round varies: `((a{1,2} | b){2}, b)` is accepted.
- **`xs:NOTATION` without an enumeration is accepted as a member type of a union.** XSD does not allow it, but the W3C suite calls such a schema valid. See [ADR-034](./adr/ADR-034-schema-validation.md).
- `xs:import`, `xs:include`, `xs:redefine` (external schema loading) — explicitly deferred. See [ADR-009](./adr/ADR-009-deferred-xsd-features.md).
