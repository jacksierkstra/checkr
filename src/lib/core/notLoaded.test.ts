import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const NAMES =
  'xmlns:t="urn:t" xmlns:o="urn:o" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';

const INCLUDE = '<xs:include schemaLocation="a.xsd"/>';
const REDEFINE = '<xs:redefine schemaLocation="a.xsd"/>';
const IMPORT = '<xs:import namespace="urn:o"/>';

const KEY = '<xs:selector xpath="i"/><xs:field xpath="@a"/>';

interface Options {
  /** The first children of the schema. */
  load?: string;
  /** More global declarations. */
  globals?: string;
  /** Identity constraints of the root. */
  constraints?: string;
  target?: string;
}

/** The errors of a root with these children, in a schema with target namespace urn:t. */
const codes = (
  children: string,
  { load = "", globals = "", constraints = "", target = "urn:t" }: Options = {},
) =>
  new Checkr()
    .validate(
      `<t:r ${NAMES}>${children}</t:r>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${NAMES} targetNamespace="${target}">
        ${load}${globals}
        <xs:element name="g" type="xs:int"/>
        <xs:attribute name="g" type="xs:int"/>
        <xs:complexType name="G"><xs:attribute name="n" type="xs:int"/></xs:complexType>
        <xs:element name="r"><xs:complexType><xs:choice minOccurs="0" maxOccurs="unbounded">
          <xs:element name="i"><xs:complexType>
            <xs:attribute name="a"/><xs:attribute name="b"/><xs:anyAttribute namespace="urn:t urn:o"/>
          </xs:complexType></xs:element>
          <xs:element name="v"/>
          <xs:any namespace="urn:t urn:o"/>
        </xs:choice></xs:complexType>${constraints}</xs:element>
      </xs:schema>`,
    )
    .errors.map(({ code }) => code);

const element = (type: string) => `<xs:element name="e" type="${type}"/>`;
const keyref = (refer: string) => `<xs:keyref name="ref" refer="${refer}">${KEY}</xs:keyref>`;
const key = '<xs:unique name="k"><xs:selector xpath="i"/><xs:field xpath="@b"/></xs:unique>';

describe.each([
  ["xs:include", INCLUDE, "t"],
  ["xs:redefine", REDEFINE, "t"],
  ["xs:import", IMPORT, "o"],
])("a name that an %s may declare", (_, load, prefix) => {
  it("is accepted in a reference of the schema", () => {
    expect(codes("", { load, globals: element(`${prefix}:Nope`) })).toEqual([]);
  });

  it.each([
    ["a child under a strict xs:any", `<${prefix}:nope/>`, "UNEXPECTED_ELEMENT"],
    ["an attribute under a strict xs:anyAttribute", `<i ${prefix}:nope="1"/>`, "ATTRIBUTE_INVALID"],
    ["an xsi:type", `<v xsi:type="${prefix}:Nope"/>`, "TYPE_MISMATCH"],
  ])("is accepted for %s, and only then", (_name, child, code) => {
    expect(codes(child, { load })).toEqual([]);
    expect(codes(child)).toEqual([code]);
  });

  it("is accepted for the key of an xs:keyref", () => {
    expect(codes('<i a="1"/>', { load, constraints: keyref(`${prefix}:k`) })).toEqual([]);
  });
});

describe("a name that no other schema may declare", () => {
  it("is reported in a reference to the target namespace", () => {
    expect(codes("", { load: IMPORT, globals: element("t:Nope") })).toEqual(["SCHEMA_INVALID"]);
    expect(codes("", { constraints: keyref("t:k") })).toEqual(["SCHEMA_INVALID"]);
  });

  it("is reported for a key in a namespace without an xs:import", () => {
    expect(codes('<i a="1"/>', { constraints: keyref("o:k") })).toEqual(["REFERENCE_VIOLATION"]);
  });

  it("is reported for the target namespace, also when the document names a schema for it", () => {
    expect(codes('<t:nope xsi:schemaLocation="urn:t t.xsd"/>')).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("is reported for an xsi:type with a prefix that is not declared", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${INCLUDE}<xs:element name="r"/></xs:schema>`;
    const { errors } = new Checkr().validate(`<r ${NAMES} xsi:type="p:Nope"/>`, xsd);
    expect(errors.map(({ code }) => code)).toEqual(["TYPE_MISMATCH"]);
  });
});

describe("with an xs:include", () => {
  it.each([
    ["element", "<t:g>x</t:g>", "TYPE_MISMATCH"],
    ["attribute", '<i t:g="x"/>', "ATTRIBUTE_INVALID"],
    ["type", '<v xsi:type="t:G" n="x"/>', "ATTRIBUTE_INVALID"],
  ])("still validates the %s that the schema declares", (_, child, code) => {
    expect(codes(child, { load: INCLUDE })).toEqual([code]);
  });

  it("still checks an xs:keyref to a key that the schema declares", () => {
    const options = { load: INCLUDE, constraints: key + keyref("t:k") };
    expect(codes('<i b="1"/><i a="1"/>', options)).toEqual([]);
    expect(codes('<i b="1"/><i a="2"/>', options)).toEqual(["REFERENCE_VIOLATION"]);
  });
});

it("does not compare an xs:keyref with a key of the same local name in another namespace", () => {
  const constraints = key + keyref("o:k");
  expect(codes('<i b="1"/><i a="2"/>', { load: IMPORT, constraints })).toEqual([]);
});

describe("whitespace around a namespace", () => {
  it("does not count in the targetNamespace", () => {
    const target = " urn:t ";
    expect(codes("<t:g>1</t:g>", { target })).toEqual([]);
    expect(codes("", { target, globals: element("t:Nope") })).toEqual(["SCHEMA_INVALID"]);
    const other = `<xs:complexType name="O"><xs:sequence><xs:any namespace="##other" minOccurs="0"/></xs:sequence></xs:complexType>`;
    const child = '<v xsi:type="t:O"><t:g>1</t:g></v>';
    expect(codes(child, { target, globals: other })).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("does not count in the namespace of an xs:import", () => {
    expect(codes("<o:nope/>", { load: '<xs:import namespace=" urn:o "/>' })).toEqual([]);
  });
});
