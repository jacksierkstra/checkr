# Checkr Type System Documentation

How checkr reads a schema and validates a document with it. Decision: [ADR-035](./adr/ADR-035-one-schema-model.md).

## The model of a schema

`XSDParserImpl` parses a schema, checks it, and returns a `Schema` (`src/lib/xsd/schema.ts`). That holds the nodes of the schema document, or of [several](#schemas-in-several-documents).
It works out a type when it is first needed and remembers it. Nothing is expanded, so an element, type or group may contain itself.

The validator asks `Schema` for an `ElementDeclaration`, an `AttributeDeclaration` or a `TypeDefinition`, which elements a particle
accepts, whether an `xsi:type` may be used, which key an `xs:keyref` refers to, and whether a namespace is loaded in full. It still reads
some schema nodes itself: those of identity constraints, the `processContents` of an `xs:any`, and names for its messages.

The classes behind `Schema` are private, and the schema checks use them directly:

- `Definitions` finds what a name refers to, and the base of a type.
- `SimpleTypes` gives a simple type with all that it inherits: every facet, the patterns of each step, and the types of list items and
  union members.
- `AttributeUses` gives the attributes of a type and its `xs:anyAttribute`, with groups and the base.
- `Assertions` has each `xs:assert` and `xs:assertion` with its compiled expression, and gives those of a complex type and its base. It has the
  tests of the alternatives too.
- `Alternatives` gives the types that an element chooses from with `xs:alternative`, each with its test. The last one is the default.
- `contentModelOf` gives its particles in order, with groups and what an extension inherits.
- `Substitutions` gives the elements that may stand in for another, by `block` and the derivation of their types. An element that
  blocks substitution passes on no members to the head of its own group.
- `Definitions.blockedBy` gives the derivations that an element blocks, itself or by its type, for substitution groups and `xsi:type`
  alike. Only a complex type has a `block`, and it ignores `substitution` in `blockDefault`.

A name is a built-in type when its prefix is bound to the XSD namespace where the name is written, whatever the prefix.
`normalizeBuiltinNames` rewrites those names to `xs:` right after parsing, so the rest of the code only sees `xs:`.

## How a document is validated

`DocumentValidator` (`src/lib/validator/documentValidator.ts`) walks the document once. For each element:

1. `actualType` gives its type: that of `xsi:type`, or else the one that an [`xs:alternative`](#type-alternatives) chooses, or else the declared one.
2. `AttributeValidator` checks the attributes.
3. The content decides the rest. A simple value goes to `faultsOf`. Child elements go to `matchContent`, which follows all ways to
   match them with the particles at once. Each child is then validated against the particle that it matched.
4. When the children do not fit, `contentErrors` counts them to say why. It gives one error for each name: `UNEXPECTED_ELEMENT`
   when nothing in the type accepts it, `MISSING_REQUIRED_ELEMENT` for too few, `OCCURRENCE_VIOLATION` for too many. When all
   counts fit it is `SEQUENCE_VIOLATION`, and `CHOICE_VIOLATION` when the mistake is in an `xs:choice`.

5. The `xs:assert` elements of the type are checked last, see [assertions](#assertions).

Its records of types and values are the input for identity constraints (`identityConstraints.ts`), `xs:ID` and `xs:IDREF`
(`identifiers.ts`). Values are compared as values: `1` equals `1.0` for an `xs:decimal`.

A name that is not found is a mistake, unless a schema that is not loaded may declare it (ADR-009); then it is not checked.
`src/lib/xsd/utils/notLoaded.ts` decides that for the schema checks and the validator. It is so in a namespace of an `xs:import`, and
in the target namespace when the schema has an `xs:include`, `xs:redefine` or `xs:override`. This goes for a child or attribute under a strict wildcard,
an `xsi:type`, and the `refer` of an `xs:keyref`. What the schema does declare is always checked.

A namespace for which the document names a schema in `xsi:schemaLocation` counts too, but only for an element without a declaration and
for what a wildcard accepts, and never when it is the target namespace.

### Wildcards in XSD 1.1

`notNamespace` and `notQName` are applied in both versions. Only 1.1 looks at them when it compares a restriction with its base, or two
wildcards in one content model. An `xs:anyAttribute` in an extension allows what its own or that of the base allows. `##defined` stays only when both
have it, so the union can allow a name that neither of them allows (Structures 1.1, 3.10.6.3).

An `xs:element` and an `xs:any` may compete in 1.1. The `xs:element` takes the child, also when only the `xs:any` would let the rest fit: `(a?, any)`
rejects a single `a` and accepts two (Structures 1.1, 3.8.4.2). `matchInSteps` (`src/lib/validator/contentMatch.ts`) does this for a content model with an
`xs:any`, with the states of `src/lib/xsd/checks/contentState.ts`. It goes through the children from first to last with all places that fit, and keeps only those of an `xs:element` when there is one.
It also does this for [open content](#open-content-in-xsd-11). All other content goes to `matchContent`.

An element that a strict or lax `xs:any` accepts must have a type that derives from that of an `xs:element` with its name in the content of the type or
its base. Without a declaration of its own it gets that type. Attributes do not have this check.

### `xs:all` in XSD 1.1

An `xs:all` can have elements that repeat, `xs:any`, and an `xs:group` that holds an `xs:all`. `particleOf` puts the parts of such a group in the outer
`xs:all`. `contentModelOf` makes one `xs:all` of a base and its extension when both have the same `minOccurs`. So the validator only sees elements and wildcards in it.

`AllState` (`src/lib/xsd/checks/contentState.ts`) goes through the children once and counts. Each child goes to the `xs:element` that accepts it and has room, or else to the `xs:any`.
No other choice can be better, because two elements, or two wildcards, may not compete.

An `xs:all` cannot extend mixed content without child elements: that counts as an empty `xs:sequence` (Structures 1.1, 3.4.2.3.3).

### Open content in XSD 1.1

`contentModelOf` gives the particles of a type with `open`: what its `xs:openContent`, or else the `xs:defaultOpenContent` of the schema, accepts besides. It is not one
of the particles, so the check for ambiguity does not see it. Content that is empty without it counts as element-only, with an `xs:sequence` without parts.

- **In a document** a child goes to the open content when no particle can take it at that place, also a declared element that is there too often (Structures 1.1, 3.4.4.3). With
  `suffix`, all children after the first of those go to the open content too. `PathState` and, for an `xs:all`, `AllState` do this. An element that only the open content
  accepts, before a declared one, is a `SEQUENCE_VIOLATION` with the name of that extra element.
- **An extension** accepts what its own `xs:any` or that of its base accepts, with its own `processContents`. Without one, or with the mode `none`, it has the open content of its base.
  It cannot be `suffix` when its base is `interleave`, also when that comes from the `xs:defaultOpenContent`.
- **A restriction** does not inherit open content. What it has is [compared with the base](#restrictions-in-xsd-11) as the rest of its content.

### Restrictions in XSD 1.1

The content of a restriction may accept nothing that its base does not (Structures 1.1, 3.4.6.4). `ContentComparison` (`src/lib/xsd/checks/contentComparison.ts`) finds
out, for each type with an `xs:restriction` in `xs:complexContent`.

- **Names.** `namesIn` gives each element name that one of the two models treats in its own way, and one name for all others in a namespace.
- **The walk.** `ContentWalk` takes each name that the restriction accepts next, and lets the base take it too, with the same states as for a document. The base must accept it, and may only
  need more elements where the restriction does as well. Large values of `maxOccurs` take no time, because it jumps over counts that make no difference.
- **How a child is validated.** Where the base has a declaration, that of the restriction must keep to it: its type, `nillable`, `fixed`, `block`, alternatives and identity constraints. A
  wildcard counts as the global element that it finds, or else by its `processContents`. A declaration may restrict a strict `xs:any` that finds none, which the letter
  of the specification does not allow but many W3C tests do. An element must also have a type that fits that of an element with its name anywhere in the base.
- **`xs:all`.** All counts at once would double the number of states with each element. When both are an `xs:all`, or a model that is the same as one, the names go one by one. Another model is
  compared with each element of an `xs:all` apart, unless the base is optional, ends with open content, or has an `xs:any` with limits.
- **The limit.** After about a second of work a comparison stops. Without wildcards the table of XSD 1.0 then decides, which accepts only what fits. Otherwise the schema is
  `SCHEMA_INVALID`, with a message that the content is too large to compare. So nothing is accepted without a check.

### Identity constraints in XSD 1.1

- **`ref`** repeats a constraint of the same kind from another element. `Definitions.constraintsOf` gives the constraint that it refers to, so both elements have the
  same node, with the prefixes of where it is declared. Each element checks its own values. A keyref sees the keys of its element and of those in it; a value that two
  children have is ambiguous, and it does not see that one.
- **`xpathDefaultNamespace`** on the `xs:selector` or `xs:field`, or else on `xs:schema`, gives the namespace of element names without a prefix.
  `Definitions.xpathNamespaceOf` finds it, for assertions and alternatives too. It does not apply to attributes.
- **What a wildcard skips** is left out of what a selector or field selects: an element with all that is in it, or an attribute. `DocumentValidator` records it in `skipped`.
  In 1.0 such nodes do count, so a key on a skipped element that does not have the field gives `MISSING_REQUIRED_ELEMENT`.
- **A list of one item** is the same value as that item, so a keyref of a list type can refer to a key of its item type.
- **In a restriction** an element has at least the constraints of the element in the base, which it repeats by `ref`. In 1.0 it can have none.

### `xs:ID` in XSD 1.1

`identifierErrors` (`src/lib/validator/identifiers.ts`) finds the element that each `xs:ID` belongs to (Structures 1.1, 3.17.5.2). That is the element with the attribute,
or the parent of an element with the ID as its value.

- The same ID for two elements is `DUPLICATE_ID`. More than once for one element is allowed, as in two attributes, a list, or two children. In 1.0 each time counts.
- An `xs:ID` as the value of the root belongs to no element, which is `UNRESOLVED_IDREF`. In 1.0 it is accepted.
- A `default` or `fixed` counts for every element that lacks the attribute and for every empty element. So two elements without an attribute that has a default ID are a
  `DUPLICATE_ID`, although the ID is not in the document.

In both versions an ID or reference is also found in a list, a union and a derived type. In a union the member type that accepts the value decides.

### Schemas in several documents

`SchemaLoader` (`src/lib/xsd/documents.ts`) asks `resolveSchema` for each `xs:import`, `xs:include`, `xs:redefine` and `xs:override`, also for those in the schemas that it gets
([ADR-036](./adr/ADR-036-schemas-from-the-caller.md)). The nodes of all documents form one `Schema`. `Definitions` looks a name up by its namespace, and asks the
`xs:schema` around a node for its target namespace and for defaults such as `blockDefault`.

- A text counts once, whatever its locations are. So two schemas can import each other. Two different schemas that declare the same name are a mistake.
- An included schema without a target namespace gets that of the schema that includes it. It is parsed once for each namespace that it gets, and `adoptNamespace` notes that on
  its `xs:schema`: `namespaceOfReference` then puts a name without a prefix in that namespace. Names in values and in XPath do not change.
- An `xs:redefine` hides the definitions that it replaces: every name stands for the new one, in all schemas. `findRedefinitions` (`src/lib/xsd/redefinitions.ts`)
  notes what the reference of a new definition to its own name stands for, and `Definitions` looks there first. Two schemas that redefine the same thing declare its name twice.
- An `xs:override` puts declarations in the place of others, in the schema that it names and in all that one includes or overrides. `findOverrides`
  (`src/lib/xsd/overrides.ts`) finds which, and the checks see only the new ones. Names and prefixes in them are looked up where they are written, but defaults come from
  the schema that they are put in: `Definitions.rootOf` gives that one. What replaces nothing is ignored.
- A schema that is not supplied may declare anything in its namespace, so a name that is not found there is not checked. An `xs:import` without a
  `schemaLocation` can also mean a schema that another one brings in; then that one counts.
- With `resolveSchema`, a document must import each namespace that it refers to. Without it, such a reference is no error ([ADR-034](./adr/ADR-034-schema-validation.md)).
  XSD 1.1 needs no `xs:import` for `xsi:type` and the other three `xsi:` attributes.
- A message about a node in another document has its location. One that is not XML is a `PARSE_ERROR`.
- In XSD 1.0 a type cannot have two `xs:anyAttribute` for `##other` of two target namespaces: no single one allows what both allow. In 1.1 it can.

## Facets

- **String facets**:
  - `xs:pattern` - Regular expression in the XSD dialect; it matches the whole value, so `^` and `$` are plain characters, and `\w` does not match `_`
  - `xs:enumeration` - List of allowed values, compared as values: `1.0` fits `1` for an `xs:decimal`
  - `xs:minLength` - Minimum string length
  - `xs:maxLength` - Maximum string length
  - `xs:length` - Exact string length
  - `xs:whiteSpace` - Whitespace normalisation (`preserve`, `replace`, `collapse`)

- **Range and digit facets**, the first four also for dates, times and durations:
  - `xs:minInclusive` - Minimum value (inclusive)
  - `xs:maxInclusive` - Maximum value (inclusive)
  - `xs:minExclusive` - Minimum value (exclusive)
  - `xs:maxExclusive` - Maximum value (exclusive)
  - `xs:totalDigits` - Maximum total significant digits
  - `xs:fractionDigits` - Maximum digits after the decimal point

- **`xs:explicitTimezone`**, in XSD 1.1 and only for dates and times: whether a value must or may not have a timezone. A fault is
  `TYPE_MISMATCH` on an element, `ATTRIBUTE_INVALID` on an attribute.

- **`xs:assertion`**, in XSD 1.1, for each simple type: an XPath expression that must hold. See [assertions](#assertions).

In XSD 1.0 an `xs:anyURI` is only rejected for a `%` that escapes nothing (`100%`), a colon without a scheme before it or anything after it
(`:a`, `a:`), and a `//` without a host. XSD 1.0 counts all other characters that do not belong in a URI as escaped.

### Values in XSD 1.1

A `SimpleType` has the version of its schema, so `faultsOf`, `isSame` and `valueKey` apply the right rules without asking for it. The tables in
`src/lib/xsd/utils/builtinNames.ts` and `builtinTypeCheck.ts` have the names and the values of each version. What 1.1 changes:

- `+INF` is a number, and the year `0000` exists: it is 1 BCE and a leap year, `-0001` is 2 BCE.
- `24:00:00` is the same `xs:time` as `00:00:00`. In an `xs:dateTime` it is the start of the next day, as in 1.0.
- Any text is an `xs:anyURI`.
- A list of one item is the same value as that item. This shows in a key, and in an enumeration or `fixed` of a union with a list type.
- No value is within a `minInclusive` or `maxInclusive` of `NaN`. In both versions `NaN` is the same as itself in an enumeration or key, and zero the
  same as negative zero.

### Patterns in XSD 1.1

The grammar is that of Datatypes 1.1, appendix G. It differs from that of 1.0 in two ways, both in `src/lib/xsd/utils/xsdPattern.ts`:

- A `-` in a character class is a plain character after a range or an escape for a set of characters, such as `\w`: `[a-c-1-4]` is `a` to `c`, `-` and `1` to `4`, and `[\w-.]` is correct. A
  range still cannot begin or end with a `-` without a backslash, as in `[a--z]`.
- `\p{IsNowhere}` and `\P{IsNowhere}`, with the name of a block that checkr does not know, match every character. In 1.0 they are `SCHEMA_INVALID`. checkr
  knows the block names of XSD 1.0 only, so a later name such as `IsGreekandCoptic` also matches every character.

The functions `matches` and `tokenize` of XPath 2.0 refer to the patterns of XSD 1.0, and keep that grammar.

### Assertions

An assertion of XSD 1.1 holds an [XPath expression](./xsd-support.md#xpath-in-xsd-11), which is compiled once, with the schema. One that is false, or that gives an
error, is `ASSERTION_FAILED` with the expression as `expected`; the message has the error ([ADR-029](./adr/ADR-029-xpath-evaluation.md)).

- **`xs:assertion`** is a facet, so `faultsOf` checks it, once the value fits its type otherwise. It only sees `$value`; `.` is an error. For a value of a
  list, `$value` has each item, and for a union it has the type of the member.
- **`xs:assert`** is checked when the element, its attributes and its content were validated, also when they have mistakes. `AssertedElement`
  (`src/lib/validator/assertedNodes.ts`) shows the element with what the walk recorded. The element is a root, with nothing outside it and no type of its own, so `.` is
  text. What is in it has its type and its defaults, or no type when its value is not valid. `$value` is the typed value, and empty for an
  element that is nil, not valid or without simple content. Comments and processing instructions are not there.

Nodes are only read when an expression asks for them. An assertion with `//` on each of many nested levels still reads the lowest level many times.
`current-date()` and the like are in UTC, which is also the zone of a value without one.

### Type alternatives

In XSD 1.1 the `xs:alternative` elements of an `xs:element` choose its type. The first one with a test that holds decides, then the one without a test, and else the
declared type. An error in a test means that it does not hold.

- A test sees the element with its attributes as the document has them, without types, defaults, children or parent (`testedElement` in
  `src/lib/validator/assertedNodes.ts`). So `@n = 7.0` compares numbers, and `@n = '7.0'` compares text.
- It also sees the attributes of ancestors that are `inheritable`, with their defaults, unless the element has one with that name. The nearest ancestor wins, and an
  attribute that is not inheritable hides nothing. `DocumentValidator` keeps them while it walks. An `xs:assert` does not see them.
- An element with the type `xs:error` gets one `TYPE_MISMATCH`, also when it is nil, and what is in it is not validated.
- An `xsi:type` must derive from the chosen type, and that type decides with the element what is blocked.

### Whitespace and empty elements

Whitespace is normalised before the value and its facets are checked, on elements and attributes alike: by the
`xs:whiteSpace` facet, else by the built-in type. In a union the first member type that accepts the value decides. `xs:string` keeps it,
`xs:normalizedString` replaces, every other type collapses. So `" a "` does not fit an `xs:string` with the enumeration value `a`.

An empty element with a `default` or `fixed` has that value. A `fixed` value is compared after normalising.

## Type substitution (`xsi:type`)

The type that a document names in `xsi:type` must be the type that the element has without it or derive from that, in any number of steps;
every type derives from `xs:anyType`, every simple type from `xs:anySimpleType`. Otherwise the element gets
`TYPE_MISMATCH`, or `DERIVATION_BLOCKED` when the element or its type blocks a step. A member type of a union without facets derives
from the union; nothing derives from a type that an element declares in place. The prefix is resolved in the document, so
`xs:int` there needs an `xmlns:xs`. The declaration keeps deciding `default`, `fixed` and `nillable`; the named type decides the rest.

In XSD 1.1 every primitive type derives from `xs:anyAtomicType`, and lists and unions do not. A member type of a union inside the union only counts when
that inner union has no facets either.

## Schema checks

These things happen to a schema before it is used. Each mistake is a `SCHEMA_INVALID` error, and the document is then not validated.
From step 4 on, a step only runs when the ones before it found nothing, because it relies on that.

1. `removeExcludedNodes` leaves out the elements that `vc:` attributes keep from a processor of the chosen version. In XSD 1.1 a wrong value of such
   an attribute is a mistake, and an excluded `xs:schema` becomes an empty one.
2. `checkStructure` compares each element with its row in the table of `src/lib/xsd/checks/shapes.ts`: its attributes, their
   values, its children, and what may not be combined. A pattern must follow Datatypes 1.0, appendix F, or 1.1, appendix G
   (`src/lib/xsd/utils/xsdPattern.ts`), but a backslash before any character that is no letter or digit is accepted.
3. `checkNames` finds each reference to something that does not exist, and each name that is declared twice. A reference into a
   namespace that needs an `xs:import` is only an error with [`resolveSchema`](#schemas-in-several-documents), nor is one that an `xs:include`, `xs:redefine` or `xs:override` in the schema may
   resolve: those are not loaded (ADR-009, ADR-036). What such a reference refers to is not checked. Only `defaultAttributes` of XSD 1.1 needs the `xs:import`.
4. `checkCycles` finds each type that derives from itself, each circular substitution group, and each group or attribute group that
   contains itself with no element in between. In XSD 1.0 a union may contain itself; in 1.1 it is a mistake, also through a list or a derived type.
   In 1.1 an attribute group may contain itself: `AttributeUses` reads each group of the circle once.
5. `checkIdentityConstraints` finds an `xpath` outside the subset of Structures 1.0, 3.11.6, or with a prefix that is not declared,
   an `xs:keyref` with another number of fields than its key, and in XSD 1.1 a `ref` to a constraint of another kind. `Assertions` finds an expression that is wrong, or that checkr does not support, also in an `xs:alternative`. `checkExclusions` finds a `notQName` in a namespace that the
   wildcard does not allow anyway, and in XSD 1.1 a prefix in it that is not declared.
6. `checkDerivations` compares each type with its base (Structures 1.0, 3.4.6 and 3.14.6): the kind of base, `final` and
   `finalDefault`, a list of lists, and simple, mixed or empty content. The type of a member of a substitution group must derive
   from that of the head, and the type of an `xs:alternative` from that of its element, unless it is `xs:error`. Only the last one may have no `test`. Step 12 compares the content. In XSD 1.1 `xs:anySimpleType` and `xs:anyAtomicType` cannot be a base, item or member type,
   `mixed` cannot differ between a type and its `xs:complexContent`, and an `xs:complexContent` cannot extend a type with simple content.
7. `checkFacets` compares each facet in a restriction with the base type and with the other
   facets, by the "Constraints on Schema Components" of Datatypes 1.0, 4.3. `src/lib/xsd/checks/simpleType.ts` has the types with
   all that they inherit, and `compareValues` the order of their values. Two facets in an order that is not certain, such as `P1M` and `P30D`,
   are no error.
8. `checkNotations` finds an `xs:NOTATION` without an enumeration as the type of an element, attribute, list item or simple content,
   and an enumeration of a notation that the schema does not declare.
9. `checkDeclarations` checks each `default` and `fixed` against its type, and that the type of an attribute is simple. In XSD 1.0 an `xs:ID` can have neither. In XSD 1.1 it also finds a
   local `targetNamespace` that is not that of the schema outside a restriction.
10. `checkAttributes` collects the attributes of each type, with groups, the `defaultAttributes` of the schema and the base type. It finds a name that is there twice, in XSD 1.0 a
    second `xs:ID`, a changed `fixed` value, and what a restriction may not have: a new attribute, one that is no longer required, one
    whose type does not derive from that in the base (without a type it is `xs:anySimpleType`), or a wider `xs:anyAttribute`. In XSD 1.1 a restriction cannot
    change `inheritable` either. In an extension it finds an
    `xs:anyAttribute` that in XSD 1.0 no single one can combine with that of the base: `##other` with `##local`, but without the target namespace.
11. `checkContentModels` checks the content of each type and named group by Structures 1.0, 3.8.6: no element can match two particles
    (`src/lib/xsd/checks/ambiguity.ts`), elements with one name have one type and the same alternatives, and an `xs:all` is the whole content; in 1.1 it may also be in [another one](#xsall-in-xsd-11). A member of a
    substitution group counts as an element with its own name, unless `block` closes the group. `contentModelOf`
    (`src/lib/xsd/checks/particles.ts`) gives the particles of a type in document order, with groups expanded and what an extension
    inherits. In XSD 1.0 an `xs:any` with `notNamespace` or `notQName` is not compared. In XSD 1.1 an `xs:element` and an `xs:any` may match the same element, and an element must also have the same alternatives as the global one with its
    name, when an `xs:any` next to it or the open content accepts that one. This step also compares the mode of open content in an extension with that of the base. Two tests are the same when they compile to the same expression.
12. `checkRestrictions` compares the content of a restriction with that of its base, by the table of Structures 1.0, 3.9.6: Particle
    Valid (Restriction). It is looser than the letter of XSD 1.0 in one case: an element may restrict an optional or repeated group
    when it is optional or repeated itself, such as `a?` for `(a | b)?`. An element must keep the alternatives of the one that it restricts. See [ADR-034](./adr/ADR-034-schema-validation.md).
    In XSD 1.1 it compares [what the two accept](#restrictions-in-xsd-11) instead.

Steps 4 to 12 find what a name refers to with `Definitions` (`src/lib/xsd/checks/definitions.ts`). What compares with something that is
not loaded is not checked.

Programmer errors (null dereferences, unexpected types) propagate as thrown exceptions so they surface as stack traces rather than silent `valid: false` results (see [ADR-018](./adr/ADR-018-throw-on-programmer-errors.md)).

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

## Lists and unions

The value of an `xs:list` is split on whitespace, and each item is checked against the item type. The length facets count items;
`xs:enumeration` and `xs:pattern` apply to the whole value. An `xs:union` gives a value the first member type that accepts it. Its
own `xs:enumeration` and `xs:pattern` apply as well. A fault is `TYPE_MISMATCH` on an element, `ATTRIBUTE_INVALID` on an attribute.

## Known Limitations

- **A name that an `xs:import`, `xs:include`, `xs:redefine` or `xs:override` may declare is not checked** when its schema is not loaded. With an
  `xs:include`, that hides a typing mistake in a name of the target namespace under a strict wildcard or in an `xsi:type`.
- **An ambiguous content model with a group that repeats a fixed number of times is not always found**, when the length of a round varies: `((a{1,2} | b){2}, b)` is accepted.
- **`xs:NOTATION` without an enumeration is accepted as a member type of a union.** XSD 1.0 does not allow it, but the W3C suite calls such a schema valid
  (`particlesZ007`). XSD 1.1 only forbids to validate a value with it, so there the member accepts no value.
- **The prefix of an `xs:QName` in `$value` of an `xs:assertion` is looked up in the schema**, not in the document. An `xs:assert` does use the document.
