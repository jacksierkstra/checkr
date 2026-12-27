# Checkr Type System Documentation

This document provides detailed information about the enhanced type system implemented in the Checkr XML validation library.

## Overview

The type system in Checkr supports rich type references, inheritance through extensions, and restrictions with facets. This allows for validating complex XML structures defined in XSD schemas.

## Type References

Type references allow elements to utilize type definitions from elsewhere in the schema. The type reference resolver handles:

- Simple type references (`type="xs:string"`)
- Complex type references (`type="CustomType"`)
- Namespaced type references (`type="ns1:CustomType"`)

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
`xs:whiteSpace` facet, else by the built-in type. `xs:string` keeps it, `xs:normalizedString` replaces, every other
type collapses. So `" a "` does not fit an `xs:string` with the enumeration value `a`.

An empty element with a `default` or `fixed` has that value. A `fixed` value is compared after normalising.

## Type substitution (`xsi:type`)

The type that a document names in `xsi:type` must be the declared type or derive from it, in any number of steps;
every type derives from `xs:anyType`, every simple type from `xs:anySimpleType`. Otherwise the element gets
`TYPE_MISMATCH`, or `DERIVATION_BLOCKED` when a step is blocked. `derivation` on a named type holds its base.
`declaredType` on an element holds the named simple type, because resolution replaces `type` by its built-in base.
The declaration keeps deciding `default`, `fixed` and `nillable`; the named type decides the rest.

## Performance Optimization

The type reference resolver includes several optimizations:

1. **Caching** - Resolved types are cached to avoid redundant resolution
2. **Namespacing** - Efficient namespace resolution with minimal overhead
3. **Lazy Resolution** - Types are only resolved when needed during validation

## Error Handling

When a type reference cannot be resolved, the validator skips resolution silently and continues. Programmer errors (null dereferences, unexpected types) inside the resolver propagate as thrown exceptions so they surface as stack traces rather than silent `valid: false` results (see [ADR-018](./adr/ADR-018-throw-on-programmer-errors.md)).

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

An element can have `listItemType` set to an XSD built-in type, and `listItemFacets` when the item type is an inline `xs:simpleType`. The validator splits the text content on whitespace and validates each token against the item type. Length facets (`xs:length`, `xs:minLength`, `xs:maxLength`) apply to the token count; `xs:enumeration` and `xs:pattern` apply to the full whitespace-joined value.

### Union types (`xs:union`)

An element can carry `unionMemberTypes` (a list of named types from `memberTypes=`) or `unionInlineMembers` (anonymous inline `xs:simpleType` children). The validator tries each member in order and passes if any member type accepts the value. `xs:enumeration` and `xs:pattern` on a restriction of the union apply to the value as well.

### `xs:simpleContent` restriction

When an element uses `xs:simpleContent > xs:restriction`, the facets declared in the restriction (pattern, enumeration, length, range, whiteSpace) are extracted and merged with inherited attributes from the base type.

## Known Limitations

- **Most recursive schemas are rejected** with a `PARSE_ERROR`: an element, type or group that contains itself. Only recursion inside a derived type can be accepted, and there the repeated element is not checked. A global element whose named derived type contains a child of that same type is still rejected. A group that references itself with no element in between is an invalid schema, so it is always rejected.
- **`xs:element ref` does not work in the extension of a named type.** Correct documents are rejected; in an inline type it works.
- **An `xs:simpleContent` extension of a named type does not check the value.** The attributes of the base are checked.
- **Identity constraints reject some correct documents.** An absent attribute with a `default` counts as missing, so an `xs:key` on it is an error. Values are compared as text, not by type (CK-024).
- **Identity constraints follow declared children only.** Those on or below a substitution group member, an element matched by `xs:any`, or a child that `xsi:type` adds are not checked, and an `xs:keyref` higher up does not find their keys.
- **An `xs:field` that selects an element without a simple type is not always an error.** Under an `xs:key` an empty one with an `xs:complexType` is; an empty one without a type, or with type `xs:anyType`, counts as an empty value (CK-031). Otherwise its text is compared, or the node is skipped.
- **`xs:anyAttribute` with `processContents="strict"` rejects every undeclared attribute**, also one that the schema declares globally. The default is not strict.
- **The value of an empty attribute is not checked.** `""` is accepted for an `xs:int`, and a required attribute that is empty counts as missing. Tracked as CK-033.
- **A `ref` follows the form defaults.** In a schema with a target namespace, an element or attribute that is used through a `ref` must be unqualified unless `elementFormDefault` or `attributeFormDefault` is `qualified`; it should always be qualified. A `fixed` next to an attribute `ref` is ignored. Tracked as CK-034.
- **The `xs:anyAttribute` of an `xs:attributeGroup` is ignored**, and one with a list of namespaces matches none of them. Tracked as CK-035.
- **The `namespace` and `processContents` of an `xs:any` are ignored.** Every element is accepted there. Tracked as CK-040.
- **An element of type `xs:anyType`, stated or not, cannot have text next to elements.** Tracked as CK-036.
- **An element name can be declared once in a type.** With two declarations of one name, correct documents are rejected. Tracked as CK-038.
- **Members of a substitution group are matched by local name only**, whatever their namespace. Tracked as CK-039.
- **More than one `xs:ID` attribute on an element is accepted** when they match an `xs:anyAttribute`.
- **The alternatives of an `xs:choice` are only checked when they have an inline `xs:simpleType`**, or stand in a nested sequence with its own `minOccurs` or `maxOccurs`. The value, attributes and children of any other alternative are ignored. Tracked as CK-015.
- **An `xs:any` as an alternative of an `xs:choice` is not counted.** An element that only the wildcard accepts is rejected as the choice. In a choice with a nested group, or one that is nested itself, the wildcard makes the choice optional instead.
- **The position of a repeated or optional `xs:sequence` is not checked**, nor that of an `xs:choice` or a repeated or optional reference to a sequence group, unless it is nested in such a sequence. Their elements may stand before, after or between their neighbours. The order inside such a sequence is checked.
- **An optional reference to an `xs:all` group accepts an incomplete group.** Each of its elements becomes optional. An optional `xs:all` in a type is always required (CK-037).
- **A pattern that cannot be run rejects every value** with `PATTERN_MISMATCH`, instead of rejecting the schema. That includes `\p{Is...}` with a block that XSD 1.0 does not name.
- **A type that is not under the `xs:` prefix is checked in part.** Facets of a restriction of `xsd:int` or an unprefixed `int` apply, except the range and digit facets, but the value itself is not checked. Only a nested inline type is checked in full. `xsd:ID` and `xsd:IDREF` are not checked across the document. Tracked as CK-028.
- **A named list item type or union member type is not checked.** Any value is accepted. The same goes for an inline union member that is a list or union itself.
- **`xsi:type` is not checked in full.** A built-in type there is ignored (CK-030). A member type is rejected for a declared union. For an element with an inline type, a type that derives from the built-in base of the inline type is accepted, and any type when there is no such base. The attributes of a named type with `xs:simpleContent`, and its facets when that is a restriction, are not checked.
- **Schemas are not validated.** An invalid schema is usually accepted. Tracked as CK-013.
- **List items and union members of an attribute are not checked**, named or inline. The facets on the list or union do apply. Tracked as CK-017.
- `xs:import`, `xs:include`, `xs:redefine` (external schema loading) — explicitly deferred. See [ADR-009](./adr/ADR-009-deferred-xsd-features.md).
