# Checkr

[![CI](https://github.com/jacksierkstra/checkr/actions/workflows/ci.yml/badge.svg)](https://github.com/jacksierkstra/checkr/actions/workflows/ci.yml)
[![Conformance and benchmark](https://github.com/jacksierkstra/checkr/actions/workflows/conformance.yml/badge.svg)](https://jacksierkstra.github.io/checkr/)
[![npm](https://img.shields.io/npm/v/@jacksierkstra/checkr)](https://www.npmjs.com/package/@jacksierkstra/checkr)
[![License](https://img.shields.io/github/license/jacksierkstra/checkr)](LICENSE)

Validates XML documents against XSD 1.0 schemas, in Node.js and the browser. Written in TypeScript.

## Use cases

- Check XML from a partner or supplier, such as orders and invoices, before you process it.
- Validate a file in the browser before it is uploaded, without a server.
- Test that the XML your code generates fits its schema.
- Find mistakes in a schema itself.

A schema can use others through `xs:import`, `xs:include` and `xs:redefine`, when you [supply them](#schemas-in-several-files).

## Install

```sh
npm install @jacksierkstra/checkr
```

## Usage

```ts
import { Checkr } from "@jacksierkstra/checkr";

const xsd = `
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="order">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="quantity" type="xs:positiveInteger"/>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>`;

const { valid, errors } = new Checkr().validate("<order><quantity>0</quantity></order>", xsd);

console.log(valid, errors);
```

This prints:

```
false [
  {
    code: 'TYPE_MISMATCH',
    message: 'Element <quantity> must be a valid xs:positiveInteger, but found "0".',
    element: 'quantity',
    expected: 'xs:positiveInteger',
    actual: '0'
  }
]
```

`validateAsync` takes the same arguments and returns a promise.

### Schemas in several files

Checkr never reads a file or URL itself. It calls `resolveSchema` for each `xs:import`, `xs:include` and `xs:redefine`, and you return the text of that schema. From a folder:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

const checkr = new Checkr({
  resolveSchema: ({ location }) =>
    location === undefined ? undefined : readFileSync(join("schemas", location), "utf8"),
});

checkr.validate(xml, readFileSync(join("schemas", "order.xsd"), "utf8"));
```

`location` is the `schemaLocation`, as a path from the schema that you pass to `validate`. It comes from the schema, so only read files like this for schemas
that you trust. In the browser, or to decide which schemas may be used, look them up yourself:

```ts
const schemas = new Map([["address.xsd", addressXsd]]);

new Checkr({ resolveSchema: ({ location = "" }) => schemas.get(location) });
```

The function must return the text at once, so load files that you have to wait for beforehand. What it throws, `validate` throws too. Return `undefined` for a schema
that you do not have. That is no error, as XSD says: names that Checkr then cannot find are not checked, so a forgotten file can hide mistakes. Throw an error if you
do not want that. Without `resolveSchema` every `xs:import`, `xs:include` and `xs:redefine` is skipped like this. With it, a schema of which an `xs:redefine` changes something must be there.

### XSD 1.1

Checkr follows XSD 1.0, unless you ask for 1.1:

```ts
new Checkr({ xsdVersion: "1.1" }).validate(xml, xsd);
```

With 1.1 a schema can have rules between values, as [XPath expressions](docs/xsd-support.md#xpath-in-xsd-11):

```ts
const range = `
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="range">
    <xs:complexType>
      <xs:attribute name="min" type="xs:integer"/>
      <xs:attribute name="max" type="xs:integer"/>
      <xs:assert test="@min le @max"/>
    </xs:complexType>
  </xs:element>
</xs:schema>`;

const { errors } = new Checkr({ xsdVersion: "1.1" }).validate('<range min="10" max="9"/>', range);

console.log(errors[0].code, errors[0].expected); // ASSERTION_FAILED @min le @max
```

Support for 1.1 is not complete: a schema with a part that Checkr does not support yet, such as `xs:override`, gives a `SCHEMA_INVALID`
error. The version is never taken from the schema.

## W3C conformance

On every push to `main`, CI runs Checkr against the [W3C XSD test suite](https://github.com/w3c/xsdtests), for XSD 1.0 and 1.1. It fails when a test
that used to pass breaks. **[See the latest results](https://jacksierkstra.github.io/checkr/w3c/)**, including the tests that fail and
those that are not run.

To run it yourself, clone this repository, then:

```sh
npm ci
npm run conformance
```

## Benchmark

CI also compares the speed and memory use of `main` with the latest release, on published schemas such as ISO 20022 bank statements.
**[See the latest results](https://jacksierkstra.github.io/checkr/benchmark/)**, or run `npm run benchmark` in a clone to compare your
changes with the last commit.

## More

- [Supported XSD features](docs/xsd-support.md)
- [How validation works](docs/type-system.md)

Issues and pull requests are welcome. Licensed under the [MIT License](LICENSE).
