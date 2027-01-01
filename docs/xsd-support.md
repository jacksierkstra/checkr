# Supported XSD features

Checkr follows XSD 1.0 by default, and this page is about that version unless it says otherwise.

## XSD 1.1
`new Checkr({ xsdVersion: "1.1" })` chooses XSD 1.1 ([ADR-028](./adr/ADR-028-xsd-11-support.md)). Support is not complete. What differs from 1.0 today:
- ✅ Conditional inclusion: `vc:minVersion` and the other `vc:` attributes are compared with version 1.1, a wrong value of one is a mistake in
  the schema, and an `xs:schema` that is left out itself counts as empty
- ✅ The types `xs:anyAtomicType`, `xs:dateTimeStamp`, `xs:yearMonthDuration`, `xs:dayTimeDuration` and `xs:error`, which no value fits
- ✅ The facet `xs:explicitTimezone` (`required`, `prohibited`, `optional`)
- ✅ Values: `+INF`, the year `0000`, `24:00:00` as the same `xs:time` as `00:00:00`, and any text as `xs:anyURI`
- ✅ An `xs:union` may not contain itself, nor a type made from it. `xs:anySimpleType` and `xs:anyAtomicType` cannot be a member or item type
- ✅ `final="extension"` on an `xs:simpleType`, and no types in the namespace `http://www.w3.org/2001/XMLSchema-datatypes`
- ✅ Patterns: a `-` between the ranges of a class, such as `[a-c-1-4]`, and a `\p{Is...}` with a block that is not known, which matches every
  character. See [the differences](./type-system.md#patterns-in-xsd-11)
- ✅ `xs:assert` in a complex type and `xs:assertion` in a simple one, with `xpathDefaultNamespace`, also on `xs:schema`. A value or element that does not
  satisfy one gives `ASSERTION_FAILED`. See [how assertions work](./type-system.md#assertions)
- ✅ `xs:alternative`, which chooses the type of an element by its attributes, with `xs:error` as a type that no element can have, and `inheritable` on
  `xs:attribute`. See [how alternatives work](./type-system.md#type-alternatives)
- ✅ The prefix of an `xs:QName` or `xs:NOTATION` in a document must be declared
- ✅ `defaultAttributes` on `xs:schema`, `defaultAttributesApply` on `xs:complexType`, and an `xs:attributeGroup` that contains itself
- ✅ `targetNamespace` on a local `xs:element` or `xs:attribute`; only a restriction may give another one than that of the schema
- ✅ Several heads in `substitutionGroup`
- ✅ An `xs:attribute` may refer to `xsi:type` and the other `xsi:` attributes, and may not have `fixed` with `use="prohibited"`
- ✅ An `xs:element` next to an `xs:any` that also accepts it. The `xs:element` takes the child, so `(a?, any)` does not accept a single `a`.
  See [how the two compete](./type-system.md#wildcards-in-xsd-11)
- ✅ An element that an `xs:any` accepts must have a type that fits an `xs:element` with its name in the same content
- ✅ `notNamespace` and `notQName` count when wildcards are compared or combined, and a prefix in `notQName` must be declared
- ✅ `xs:all` with elements that repeat, `xs:any`, and an `xs:group` that holds an `xs:all` itself. An `xs:all` can extend one with the same
  `minOccurs`, and together they are one. See [how it works](./type-system.md#xsall-in-xsd-11)
- ✅ `mixed` on an `xs:complexType` and on its `xs:complexContent` may not differ
- ✅ `ref` on `xs:key`, `xs:unique` and `xs:keyref`, and `xpathDefaultNamespace` for `xs:selector` and `xs:field`. What a wildcard skips is not selected. See
  [how it works](./type-system.md#identity-constraints-in-xsd-11)
- ✅ `xs:openContent` with the modes `none`, `interleave` and `suffix`, and `xs:defaultOpenContent` with `appliesToEmpty`.
  See [how it works](./type-system.md#open-content-in-xsd-11)
- ✅ Several `xs:ID` attributes on one element, and a `default` or `fixed` on an `xs:ID`. The same ID may be there more than once for one element.
  See [how it works](./type-system.md#xsid-in-xsd-11)
- ✅ A restriction may have any content model that accepts nothing which its base does not, such as an `xs:choice` in another order, or an `xs:sequence`
  for an `xs:all`. See [how the two are compared](./type-system.md#restrictions-in-xsd-11)
- ✅ An `xs:complexContent` cannot extend a type with simple content, also when it only adds attributes
- 🚧 An `xs:ENTITY` or `xs:ENTITIES` only has to be a name, or a list of names, in both versions. Whether the DTD declares that entity is not checked
- 🚧 A restriction that is too large to compare with its base is rejected, with a message that says so
- ✅ `xs:override`, when the caller supplies the other schema. In 1.0 it gives a `SCHEMA_INVALID` error

## XPath in XSD 1.1
checkr has its own engine for a subset of XPath 2.0 ([ADR-029](./adr/ADR-029-xpath-evaluation.md)). `xs:assert`, `xs:assertion`
and `xs:alternative` use it. What it supports:
- ✅ Paths over all axes but `namespace`, with predicates and the node tests `node()`, `text()`, `comment()`, `processing-instruction()`, `element()` and
  `attribute()`. A path that starts with `/` or `//` gives an error, because an expression sees an element and not its document
- ✅ `or`, `and`, `=`, `!=`, `<`, `<=`, `>`, `>=`, `eq`, `ne`, `lt`, `le`, `gt`, `ge`, `is`, `<<`, `>>`, `to`, `+`, `-`, `*`, `div`, `idiv`, `mod`, `union`, `|`,
  `intersect`, `except`
- ✅ `if`, `for`, `some`, `every`, `instance of`, `cast as`, `castable as`, and a constructor such as `xs:date()` for each built-in atomic type but
  `xs:NOTATION`
- ✅ Arithmetic on decimals, doubles, floats, dates, times and durations. Decimals are not rounded, but a quotient is cut off 20 digits after those of its
  operands. Seconds of dates, times and durations are rounded to microseconds
- ✅ Strings: `string`, `concat`, `string-join`, `string-length`, `normalize-space`, `upper-case`, `lower-case`, `starts-with`, `ends-with`, `contains`,
  `substring`, `substring-before`, `substring-after`, `matches`, `tokenize`
- ✅ Numbers: `number`, `abs`, `floor`, `ceiling`, `round`, `sum`, `avg`, `min`, `max`
- ✅ Sequences and booleans: `true`, `false`, `not`, `boolean`, `data`, `empty`, `exists`, `count`, `exactly-one`, `distinct-values`, `index-of`, `position`, `last`
- ✅ Names: `name`, `local-name`, `namespace-uri`, `node-name`, `in-scope-prefixes`, `resolve-QName`, `namespace-uri-from-QName`
- ✅ Dates: `current-date`, `current-dateTime`, `implicit-timezone`, and the parts of an `xs:date`, `xs:dateTime` and `xs:time`, such as `year-from-date`
- ✅ `root`, `default-collation`, and `base-uri` and `static-base-uri`, which are always empty, as is `collection()`. `doc` and `collection` with a
  URI give an error: checkr loads nothing
- 🚧 Not supported: `treat as`, `document-node()`, `schema-element()`, `schema-attribute()`, types of the schema itself, collations and other functions

## Structure and content models
- ✅ `xs:sequence`, `xs:choice`
- ✅ `xs:all` — order-independent children, each allowed at most once; per-child `minOccurs`/`maxOccurs` enforced (XSD 1.0: element-only children, no nesting)
- ✅ `xs:element`, `xs:complexType`, `xs:simpleType`
- ✅ `xs:simpleContent` with extension and restriction
- ✅ `xs:group` and `xs:attributeGroup` — named model groups and attribute groups with `ref` expansion
- ✅ `xs:substitutionGroup` — element substitution including transitive chains
- ✅ `xs:abstract` element declarations
- ✅ `xs:sequence` child-order enforcement
- ✅ Unexpected element and attribute detection

## Type system and inheritance
- ✅ Type inheritance (`xs:extension`, `xs:restriction`) for both simple and complex types
- ✅ `xs:list` — whitespace-separated lists with per-item type validation
- ✅ `xs:union` — simple type unions, both `memberTypes=` and inline `xs:simpleType` member children
- ✅ `block` / `final` / `blockDefault` / `finalDefault` derivation control

## Facets and constraints
- ✅ `xs:enumeration`, `xs:pattern` (one of the patterns in a restriction must match, in each step of the derivation)
- ✅ `xs:minLength`, `xs:maxLength`, `xs:length`
- ✅ `xs:totalDigits`, `xs:fractionDigits`
- ✅ `xs:whiteSpace` facet (`preserve`, `replace`, `collapse`)
- ✅ `minInclusive`, `maxInclusive`, `minExclusive`, `maxExclusive`, on numbers, dates, times and durations

## Attributes
- ✅ Attribute validation (`xs:attribute`) — required, optional, fixed, default, prohibited (`use="prohibited"`)
- ✅ Inline `xs:simpleType` child of `xs:attribute` with full facet support

## Built-in simple types
All 44 XSD 1.0 built-in types are validated — 19 primitives (`xs:string`, `xs:boolean`, `xs:decimal`, `xs:float`, `xs:double`, `xs:dateTime`, `xs:date`, `xs:time`, `xs:duration`, `xs:gYear`, `xs:gYearMonth`, `xs:gMonth`, `xs:gMonthDay`, `xs:gDay`, `xs:hexBinary`, `xs:base64Binary`, `xs:anyURI`, `xs:QName`, `xs:NOTATION`) plus 25 derived integer, string, and token types.

## Element-level features
- ✅ `xs:nillable` elements with `xsi:nil` support
- ✅ Element `default` and `fixed` value constraints
- ✅ `xs:key`, `xs:unique`, `xs:keyref` — identity constraint validation
- ✅ `xs:ID` uniqueness and `xs:IDREF` referential integrity
- ✅ Namespace support and resolution (`elementFormDefault`, `attributeFormDefault`, `form`)

## Wildcards and notation
- ✅ `xs:any` and `xs:anyAttribute` wildcards, with `processContents` enforcement (strict / lax / skip)
- ✅ `xs:any` and `xs:anyAttribute` `namespace` constraint (`##any`, `##local`, `##targetNamespace`, `##other`, a list of URIs), also in an `xs:group` or `xs:attributeGroup`
- ✅ `xs:notation` declaration parsing and `xs:NOTATION` value validation
- ✅ An `xs:QName` or `xs:NOTATION` is compared with an enumeration or a `fixed` value by its namespace, whatever its prefix is

## Annotation elements
`xs:annotation`, `xs:documentation`, and `xs:appinfo` are silently ignored — they are purely informational and carry no validation semantics.

## Mistakes in the schema
A mistake in the schema gives `SCHEMA_INVALID` errors, and the document is not validated. Checked today:
- ✅ References to a type, element, attribute, group, attribute group or key that does not exist
- ✅ With `resolveSchema`, an `xs:import` of the own namespace, an `xs:import`, `xs:include`, `xs:redefine` or `xs:override` that gives a schema with another namespace, two different versions of one schema by an `xs:override`, a redefinition of something that does not exist or that breaks the rules for it, and a reference into a namespace that its document does not import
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
- ✅ An attribute that a type has twice, in XSD 1.0 a second `xs:ID` attribute, and attributes or an `xs:anyAttribute` that a restriction may not have
- ✅ A `default` or `fixed` that its type does not accept, or in XSD 1.0 on an `xs:ID`
- ✅ An ambiguous content model: an element that can match two particles, such as the second `a` of `(a?, a)`, or, in XSD 1.0, a declared element next to an `xs:any` that also accepts it
- ✅ Two elements with one name and different types in one content model
- ✅ An `xs:all` that is not the whole content of a type, or that a group reference repeats
- ✅ A restriction of a content model that allows what its base does not, such as a required element that becomes optional
- ✅ An `xpath` of a selector or field that XSD does not allow, such as `a[1]` or `//a`, or with a prefix that is not declared
- ✅ An `xs:keyref` with another number of fields than its key
- ✅ An `xs:notation` with neither `public` nor `system`, an `xs:NOTATION` used without an enumeration, and an enumeration of a notation that does not exist

The checks run in steps, and a step only runs when the ones before it found nothing. So there can be more mistakes than are reported.
A reference to something that an `xs:import`, `xs:include`, `xs:redefine` or `xs:override` would have to load, and that is not supplied, is not an error. A few other
mistakes are not found, see the [known limitations](./type-system.md#known-limitations). Decision: [ADR-034](./adr/ADR-034-schema-validation.md).

An element with a condition such as `vc:minVersion="1.1"` that the chosen version does not meet is left out. `notNamespace` and `notQName`
of XSD 1.1 are applied on a wildcard, in both versions; only 1.1 compares them.

## Schemas in several documents
- ✅ `xs:import`, when the caller supplies the other schema with `resolveSchema` ([ADR-036](./adr/ADR-036-schemas-from-the-caller.md)). Without that option it is skipped. See [how it works](./type-system.md#schemas-in-several-documents)
- ✅ `xs:include`, in the same way. A schema without a target namespace gets that of each schema that includes it
- ✅ `xs:redefine`, in the same way: types that derive from themselves, and groups and attribute groups that hold or restrict the original.
  A schema of which something is redefined must be supplied
