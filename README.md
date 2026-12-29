# Checkr

![CI](https://github.com/jacksierkstra/checkr/actions/workflows/ci.yml/badge.svg)
![NPM Version](https://img.shields.io/npm/v/@jacksierkstra/checkr)
![License](https://img.shields.io/github/license/jacksierkstra/checkr)

Checkr is a **TypeScript-based XML validation library** for validating XML documents against XSD schemas. It is designed to be lightweight, and extensible. Its only runtime dependency is `@xmldom/xmldom`, the fallback parser for runtimes without a global `DOMParser` (Node.js).

## Features

- **Pure TypeScript**: Works in Node.js and browsers, using the native `DOMParser` path when available and a Node fallback otherwise.
- **Extensible Architecture**: Supports plugin-like extensibility.
- **Comprehensive Validation**: Handles global elements, complex types, attributes, constraints, and more.
- **XSD 1.0 Support**: Covers basic to advanced features like `xs:sequence`, `xs:choice`, `xs:extension`, `xs:restriction`, enumerations, and pattern constraints.
- **Type Inheritance**: Full support for type extension and restriction mechanisms.
- **Performance Optimized**: Looks up a type when it is first needed and remembers it, and walks the document once.

## Installation

```sh
npm install @jacksierkstra/checkr
```

or

```sh
yarn add @jacksierkstra/checkr
```

## Usage

```ts
import { Checkr } from "@jacksierkstra/checkr";

const xml = `<root><element>Value</element></root>`;
const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
              <xs:element name="root">
                <xs:complexType>
                  <xs:sequence>
                    <xs:element name="element" type="xs:string"/>
                  </xs:sequence>
                </xs:complexType>
              </xs:element>
            </xs:schema>`;

const validator = new Checkr();
const result = validator.validate(xml, xsd);

console.log('Valid: ', result.valid);
console.log('Errors: ', result.errors);

// For async call chains, use validateAsync:
// const result = await validator.validateAsync(xml, xsd);
```

## Validation Pipeline

The validation process consists of these stages:

1. **Parsing**: Convert XML and XSD into DOM structures.
2. **Global Validation**: Check elements against global definitions.
3. **Node-Level Validation**:
   - Type validation (xs:string, xs:integer, etc.)
   - Attribute validation (required vs optional, fixed values)
   - Occurrence constraints (minOccurs, maxOccurs)
   - Enumerations and pattern constraints
4. **Choice Validation**: Ensure valid `xs:choice` constraints.
5. **Recursive Validation**: Validate nested elements and structure.

## Supported XSD Features

### Structure and content models
- ✅ `xs:sequence`, `xs:choice`
- ✅ `xs:all` — order-independent children, each allowed at most once; per-child `minOccurs`/`maxOccurs` enforced (XSD 1.0: element-only children, no nesting)
- ✅ `xs:element`, `xs:complexType`, `xs:simpleType`
- ✅ `xs:simpleContent` with extension and restriction
- ✅ `xs:group` and `xs:attributeGroup` — named model groups and attribute groups with `ref` expansion
- ✅ `xs:substitutionGroup` — element substitution including transitive chains
- ✅ `xs:abstract` element declarations
- ✅ `xs:sequence` child-order enforcement
- ✅ Unexpected element and attribute detection

### Type system and inheritance
- ✅ Type inheritance (`xs:extension`, `xs:restriction`) for both simple and complex types
- ✅ `xs:list` — whitespace-separated lists with per-item type validation
- ✅ `xs:union` — simple type unions, both `memberTypes=` and inline `xs:simpleType` member children
- ✅ `block` / `final` / `blockDefault` / `finalDefault` derivation control

### Facets and constraints
- ✅ `xs:enumeration`, `xs:pattern` (multiple patterns treated as OR union)
- ✅ `xs:minLength`, `xs:maxLength`, `xs:length`
- ✅ `xs:totalDigits`, `xs:fractionDigits`
- ✅ `xs:whiteSpace` facet (`preserve`, `replace`, `collapse`)
- ✅ Numeric constraints (`minInclusive`, `maxInclusive`, `minExclusive`, `maxExclusive`)

### Attributes
- ✅ Attribute validation (`xs:attribute`) — required, optional, fixed, default, prohibited (`use="prohibited"`)
- ✅ Inline `xs:simpleType` child of `xs:attribute` with full facet support

### Built-in simple types
All 44 XSD 1.0 built-in types are validated — 19 primitives (`xs:string`, `xs:boolean`, `xs:decimal`, `xs:float`, `xs:double`, `xs:dateTime`, `xs:date`, `xs:time`, `xs:duration`, `xs:gYear`, `xs:gYearMonth`, `xs:gMonth`, `xs:gMonthDay`, `xs:gDay`, `xs:hexBinary`, `xs:base64Binary`, `xs:anyURI`, `xs:QName`, `xs:NOTATION`) plus 25 derived integer, string, and token types.

### Element-level features
- ✅ `xs:nillable` elements with `xsi:nil` support
- ✅ Element `default` and `fixed` value constraints
- ✅ `xs:key`, `xs:unique`, `xs:keyref` — identity constraint validation
- ✅ `xs:ID` uniqueness and `xs:IDREF` referential integrity
- ✅ Namespace support and resolution (`elementFormDefault`, `attributeFormDefault`, `form`)

### Wildcards and notation
- ✅ `xs:any` and `xs:anyAttribute` wildcards, with `processContents` enforcement (strict / lax / skip)
- ✅ `xs:any` and `xs:anyAttribute` `namespace` constraint (`##any`, `##local`, `##targetNamespace`, `##other`, a list of URIs), also in an `xs:group` or `xs:attributeGroup`
- ✅ `xs:notation` declaration parsing and `xs:NOTATION` value validation

### Annotation elements
`xs:annotation`, `xs:documentation`, and `xs:appinfo` are silently ignored — they are purely informational and carry no validation semantics.

### Mistakes in the schema
A mistake in the schema gives `SCHEMA_INVALID` errors, and the document is not validated. Checked today:
- ✅ References to a type, element, attribute, group, attribute group or key that does not exist
- ✅ Two global declarations of one kind, or two identity constraints, with the same name
- ✅ Elements, attributes and attribute values that XSD 1.0 does not have, or not in that place, order or number
- ✅ Combinations that are not allowed, such as `ref` with `name`, `default` with `fixed`, or `minOccurs` above `maxOccurs`
- ✅ An `id` that is not a name, or that is used twice
- ✅ A pattern that XSD does not allow, such as `[a`, `(?:a)`, `a+?` or `[\w-.]`: a literal `-` in a class goes first or last, or gets a backslash
- ✅ A facet that the base type does not have, or with a value that is not one of the base type, such as `fractionDigits` on an `xs:string`
- ✅ Facets that contradict each other or the base type: `minInclusive` above `maxInclusive`, a `maxLength` above that of the base, a change to a `fixed` one
- ✅ A type that derives from itself, a circular substitution group, and a group or attribute group that contains itself with no element in between
- ✅ A type that its base does not allow: a base of the wrong kind, one that is `final`, a list of lists, a restriction that is mixed when its base is not, or an extension that is mixed when its base is not or the other way around
- ✅ A member of a substitution group whose type does not derive from that of the head
- ✅ A `notQName` for a name that the wildcard does not allow anyway, and an `xs:anyAttribute` that cannot be combined with that of its base
- ✅ An attribute that a type has twice, a second `xs:ID` attribute, and attributes or an `xs:anyAttribute` that a restriction may not have
- ✅ A `default` or `fixed` that its type does not accept, or on an `xs:ID`
- ✅ An ambiguous content model: an element that can match two particles, such as the second `a` of `(a?, a)`, or a declared element next to an `xs:any` that also accepts it
- ✅ Two elements with one name and different types in one content model
- ✅ An `xs:all` that is not the whole content of a type, or that a group reference repeats
- ✅ A restriction of a content model that allows what its base does not, such as a required element that becomes optional
- ✅ An `xpath` of a selector or field that XSD does not allow, such as `a[1]` or `//a`, or with a prefix that is not declared
- ✅ An `xs:keyref` with another number of fields than its key
- ✅ An `xs:notation` with neither `public` nor `system`, an `xs:NOTATION` used without an enumeration, and an enumeration of a notation that does not exist

The checks run in steps, and a step only runs when the ones before it found nothing. So there can be more mistakes than are reported.
A reference to something that an `xs:import`, `xs:include` or `xs:redefine` would have to load is not an error. A few other
mistakes are not found, see the [known limitations](docs/type-system.md#known-limitations). Decision: [ADR-034](docs/adr/ADR-034-schema-validation.md).

An element with a condition such as `vc:minVersion="1.1"` that XSD 1.0 does not meet is left out. `notNamespace` and `notQName`
of XSD 1.1 are applied on a wildcard.

### Out of scope
- 🚧 **`xs:import`, `xs:include`, `xs:redefine`** — single-document schemas only; multi-document composition is not supported. See [ADR-009](docs/adr/ADR-009-deferred-xsd-features.md).

## Running Tests

To run the test suite:

```sh
npm test
```

### W3C conformance

Checkr is also run against the [W3C XSD test suite](https://github.com/w3c/xsdtests):

```sh
npm run conformance               # fails when a test that used to pass breaks
npm run conformance -- --report   # pass rates and failure kinds
```

It currently gives the expected verdict on 38,058 of 38,098 tests (99.9%). Tests for XSD 1.1 and for
schemas spread over several documents are left out. The suite only records valid or invalid, so a test can
pass for the wrong reason. The known failures are listed in `scripts/conformance/baseline.json`, those that
cannot pass with their reason in `scripts/conformance/unreachable.json`, and
[docs/research/w3c-conformance.md](docs/research/w3c-conformance.md) explains the main causes behind the first baseline.

## Contributing

Contributions are welcome! Feel free to open issues and pull requests.

## License

This project is licensed under the **MIT License**.

---

> Maintained by [@jacksierkstra](https://github.com/jacksierkstra)

