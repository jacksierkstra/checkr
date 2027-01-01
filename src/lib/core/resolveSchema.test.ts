import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema"';
const INVALID = ["SCHEMA_INVALID"];

/** A schema with a target namespace, whose prefix is that of the namespace: `urn:a` is `a`. */
const schema = (name: string, body: string, attributes = ""): string =>
  `<xs:schema ${XS} ${["a", "b", "c"].map((p) => `xmlns:${p}="urn:${p}"`).join(" ")} ` +
  `${name && `targetNamespace="urn:${name}"`} ${attributes}>${body}</xs:schema>`;
const imports = (name: string, location = `${name}.xsd`): string =>
  `<xs:import namespace="urn:${name}" schemaLocation="${location}"/>`;
const element = (name: string, attributes: string, content = ""): string =>
  `<xs:element name="${name}" ${attributes}>${content}</xs:element>`;
const sequence = (content: string): string => `<xs:sequence>${content}</xs:sequence>`;
const holding = (content: string): string => `<xs:complexType>${content}</xs:complexType>`;

type Files = Record<string, string>;
type Version = "1.0" | "1.1";

const validate = (xml: string, xsd: string, files: Files, xsdVersion: Version = "1.0") =>
  new Checkr({
    xsdVersion,
    resolveSchema: ({ location }) => (location === undefined ? undefined : files[location]),
  }).validate(xml, xsd).errors;
const codesOf = (...input: Parameters<typeof validate>): string[] =>
  validate(...input).map(({ code }) => code);

/** An element a:r that holds b:e, an xs:int of another schema. */
const MAIN = schema(
  "a",
  imports("b") + element("r", "", holding(sequence('<xs:element ref="b:e"/>'))),
);
const B = schema("b", element("e", 'type="xs:int"'));
const doc = (value: string) => `<r xmlns="urn:a"><e xmlns="urn:b">${value}</e></r>`;

describe("resolveSchema", () => {
  it("lets a document be validated against the schemas of both its namespaces", () => {
    expect(codesOf(doc("1"), MAIN, { "b.xsd": B })).toEqual([]);
    expect(codesOf(doc("x"), MAIN, { "b.xsd": B })).toEqual(["TYPE_MISMATCH"]);
  });

  it("is not needed: without it the other schema is not looked at", () => {
    expect(new Checkr().validate(doc("x"), MAIN).errors).toEqual([]);
  });

  it("may leave out an imported schema, which is then not checked", () => {
    expect(codesOf(doc("x"), MAIN, {})).toEqual([]);
  });

  it("gets the location as seen from the document that asks", () => {
    const asked: unknown[] = [];
    const files: Files = {
      "types/b.xsd": schema("b", imports("c", "../common/c.xsd")),
      "common/c.xsd": schema("c", '<xs:import schemaLocation="http://example.com/x/none.xsd"/>'),
      "http://example.com/x/none.xsd": `<xs:schema ${XS}>${imports("d", "./d.xsd")}</xs:schema>`,
    };
    new Checkr({
      resolveSchema: (request) => {
        asked.push(request);
        return files[request.location ?? ""];
      },
    }).validate(
      "<x/>",
      schema("a", imports("b", " types/b.xsd ") + '<xs:import namespace="urn:e"/>'),
    );
    expect(asked).toEqual([
      { location: "types/b.xsd", base: undefined, namespace: "urn:b" },
      { location: undefined, base: undefined, namespace: "urn:e" },
      { location: "common/c.xsd", base: "types/b.xsd", namespace: "urn:c" },
      { location: "http://example.com/x/none.xsd", base: "common/c.xsd", namespace: undefined },
      {
        location: "http://example.com/x/d.xsd",
        base: "http://example.com/x/none.xsd",
        namespace: "urn:d",
      },
    ]);
  });

  it("keeps the .. of a path above the schema that was passed", () => {
    const files = { "../b.xsd": schema("b", imports("c")), "../c.xsd": schema("c", "<xs:bad/>") };
    expect(codesOf("<x/>", schema("a", imports("b", "../b.xsd")), files)).toContain(
      "SCHEMA_INVALID",
    );
  });

  it("throws what the function throws, and for a Promise", () => {
    const fail = (resolveSchema: () => never) => () =>
      new Checkr({ resolveSchema }).validate("<r/>", MAIN);
    const error = new Error("no such file");
    expect(
      fail(() => {
        throw error;
      }),
    ).toThrow(error);
    expect(fail((() => Promise.resolve(B)) as unknown as () => never)).toThrow(TypeError);
  });
});

describe("an imported schema", () => {
  it("is named in the message about a mistake in it", () => {
    const [error] = validate("<r/>", MAIN, { "b.xsd": schema("b", element("e", 'type="b:no"')) });
    expect(error).toMatchObject({ code: "SCHEMA_INVALID", actual: "b:no" });
    expect(error.message).toContain('in "b.xsd"');
  });

  it("is a PARSE_ERROR with its location when it is not XML", () => {
    const errors = validate("<r/>", MAIN, { "b.xsd": "<xs:schema" });
    expect(errors).toMatchObject([{ code: "PARSE_ERROR", actual: "b.xsd" }]);
  });

  it.each([
    ["another target namespace", imports("b"), schema("c", "")],
    ["no target namespace", imports("b"), `<xs:schema ${XS}/>`],
    ["a namespace that the import does not name", '<xs:import schemaLocation="b.xsd"/>', B],
    ["a root that is no xs:schema", imports("b"), "<b/>"],
  ])("may not have %s", (_, node, file) => {
    expect(codesOf("<x/>", schema("a", node), { "b.xsd": file })).toContain("SCHEMA_INVALID");
  });

  it("must be of another namespace than the schema that imports it", () => {
    expect(codesOf("<x/>", schema("b", imports("b")), { "b.xsd": B })).toEqual(INVALID);
    const none = '<xs:import schemaLocation="n.xsd"/>';
    expect(codesOf("<x/>", schema("", none), {})).toEqual(INVALID);
  });

  it("can have no target namespace", () => {
    const main = schema(
      "a",
      '<xs:import schemaLocation="n.xsd"/>' +
        element("r", "", holding(sequence('<xs:element ref="e"/>'))),
    );
    const files = { "n.xsd": `<xs:schema ${XS}>${element("e", 'type="xs:int"')}</xs:schema>` };
    expect(codesOf('<a:r xmlns:a="urn:a"><e>1</e></a:r>', main, files)).toEqual([]);
    expect(codesOf('<a:r xmlns:a="urn:a"><e>x</e></a:r>', main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("can import the schema that imports it", () => {
    const main = schema(
      "a",
      `${imports("b")}${element("r", 'type="b:t"')}${element("s", 'type="xs:int"')}`,
    );
    const type = `<xs:complexType name="t">${sequence('<xs:element ref="a:s"/>')}</xs:complexType>`;
    const files = { "b.xsd": schema("b", imports("a") + type), "a.xsd": main };
    expect(codesOf('<r xmlns="urn:a"><s>1</s></r>', main, files)).toEqual([]);
    expect(codesOf('<r xmlns="urn:a"><s>x</s></r>', main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("counts once when two locations give it", () => {
    const main = schema(
      "a",
      imports("b", "1/b.xsd") + imports("b", "2/b.xsd") + element("r", 'type="xs:int"'),
    );
    expect(codesOf('<r xmlns="urn:a">1</r>', main, { "1/b.xsd": B, "2/b.xsd": B })).toEqual([]);
    const other = schema("b", element("e", 'type="xs:date"'));
    expect(codesOf("<x/>", main, { "1/b.xsd": B, "2/b.xsd": other })).toEqual(INVALID);
  });

  it.each(["include", "redefine"])("may not have an xs:%s yet", (name) => {
    const main = schema("a", `<xs:${name} schemaLocation="o.xsd"/>`);
    expect(codesOf("<x/>", main, {})).toEqual(INVALID);
    expect(new Checkr().validate("<x/>", main).errors).not.toContainEqual(
      expect.objectContaining({ code: "SCHEMA_INVALID" }),
    );
  });
});

describe("a reference to another namespace", () => {
  const USES_C = schema("b", element("e", 'type="c:t"'));
  const C = schema("c", '<xs:simpleType name="t"><xs:restriction base="xs:int"/></xs:simpleType>');

  it("needs an xs:import in its own document", () => {
    const main = schema("a", imports("b") + imports("c"));
    const files = { "b.xsd": USES_C, "c.xsd": C };
    expect(codesOf("<x/>", main, files)).toEqual(INVALID);
    const fixed = {
      ...files,
      "b.xsd": USES_C.replace("<xs:element", `${imports("c")}<xs:element`),
    };
    expect(codesOf('<e xmlns="urn:b">1</e>', main, fixed)).toEqual([]);
  });

  it("must be to something that the schema declares, when that is there", () => {
    const main = schema("a", imports("b") + element("r", 'type="b:no"'));
    expect(codesOf("<x/>", main, { "b.xsd": B })).toEqual(INVALID);
    expect(codesOf('<r xmlns="urn:a"/>', main, {})).toEqual([]);
  });

  it("can be to an attribute in the namespace of xml", () => {
    const main = schema(
      "a",
      '<xs:import namespace="http://www.w3.org/XML/1998/namespace" schemaLocation="xml.xsd"/>' +
        element("r", "", holding('<xs:attribute ref="xml:space"/>')),
    );
    const files = {
      "xml.xsd":
        `<xs:schema ${XS} targetNamespace="http://www.w3.org/XML/1998/namespace">` +
        '<xs:attribute name="space" type="xs:int"/></xs:schema>',
    };
    expect(codesOf('<r xmlns="urn:a" xml:space="1"/>', main, files)).toEqual([]);
    expect(codesOf('<r xmlns="urn:a" xml:space="x"/>', main, files)).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codesOf("<x/>", main.replace("xml:space", "xml:no"), files)).toEqual(INVALID);
  });
});

describe("what goes over several schemas", () => {
  it("is a substitution group", () => {
    const main = schema(
      "a",
      imports("b") + element("s", 'type="xs:int" substitutionGroup="b:head"'),
    );
    const group = element("head", 'type="xs:int" abstract="true"');
    const list = element("r", "", holding(sequence('<xs:element ref="b:head"/>')));
    const files = { "b.xsd": schema("b", group + list) };
    expect(codesOf('<r xmlns="urn:b"><s xmlns="urn:a">1</s></r>', main, files)).toEqual([]);
    expect(codesOf('<r xmlns="urn:b"><head>1</head></r>', main, files)).toEqual([
      "ABSTRACT_ELEMENT",
    ]);
  });

  it("is an xsi:type", () => {
    const main = schema("a", imports("b") + element("r", 'type="xs:integer"'));
    const type = '<xs:simpleType name="t"><xs:restriction base="xs:byte"/></xs:simpleType>';
    const xml = (value: string) =>
      '<r xmlns="urn:a" xmlns:b="urn:b" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      `xsi:type="b:t">${value}</r>`;
    const files = { "b.xsd": schema("b", type) };
    expect(codesOf(xml("1"), main, files)).toEqual([]);
    expect(codesOf(xml("1000"), main, files)).toHaveLength(1);
  });

  it("is a strict wildcard", () => {
    const main = schema(
      "a",
      imports("b") + element("r", "", holding(sequence('<xs:any namespace="##other"/>'))),
    );
    expect(codesOf(doc("1"), main, { "b.xsd": B })).toEqual([]);
    expect(codesOf(doc("x"), main, { "b.xsd": B })).toEqual(["TYPE_MISMATCH"]);
    const unknown = '<r xmlns="urn:a"><no xmlns="urn:b"/></r>';
    expect(codesOf(unknown, main, { "b.xsd": B })).toHaveLength(1);
    expect(codesOf(unknown, main, {})).toEqual([]);
  });

  it("is an xs:keyref to a key of another namespace", () => {
    const path = (name: string) => `<xs:selector xpath="${name}"/><xs:field xpath="@id"/>`;
    const id = '<xs:attribute name="id"/>';
    const main = schema(
      "a",
      imports("b") +
        element(
          "r",
          "",
          holding(sequence('<xs:element ref="b:list"/>' + element("use", "", holding(id)))) +
            `<xs:keyref name="ref" refer="b:key">${path("use")}</xs:keyref>`,
        ),
    );
    const list = element(
      "list",
      "",
      holding(sequence(element("item", "", holding(id)))) +
        `<xs:key name="key">${path("item")}</xs:key>`,
    );
    const xml = (used: string) =>
      `<a:r xmlns:a="urn:a"><b:list xmlns:b="urn:b"><item id="1"/></b:list><use id="${used}"/></a:r>`;
    const files = { "b.xsd": schema("b", list) };
    expect(codesOf(xml("1"), main, files)).toEqual([]);
    expect(codesOf(xml("2"), main, files)).toHaveLength(1);
  });

  it("is a default of the xs:schema, which only counts in its own document", () => {
    const main = schema(
      "a",
      imports("b") + element("r", 'type="b:t"'),
      'elementFormDefault="unqualified"',
    );
    const type = `<xs:complexType name="t">${sequence(element("e", ""))}</xs:complexType>`;
    const files = { "b.xsd": schema("b", type, 'elementFormDefault="qualified"') };
    expect(codesOf('<a:r xmlns:a="urn:a"><e xmlns="urn:b"/></a:r>', main, files)).toEqual([]);
    expect(codesOf('<a:r xmlns:a="urn:a"><e/></a:r>', main, files)).not.toEqual([]);
  });

  it("is an xs:anyAttribute for ##other of two namespaces, which only 1.1 can combine", () => {
    const wildcard = '<xs:anyAttribute namespace="##other" processContents="skip"/>';
    const group = `<xs:attributeGroup name="g">${wildcard}</xs:attributeGroup>`;
    const main = schema(
      "a",
      imports("b") + element("r", "", holding(`<xs:attributeGroup ref="b:g"/>${wildcard}`)),
    );
    const files = { "b.xsd": schema("b", group) };
    const xml = (name: string) => `<r xmlns="urn:a" xmlns:p="urn:${name}" p:x="1"/>`;
    expect(codesOf(xml("c"), main, files)).toEqual(INVALID);
    expect(codesOf(xml("c"), main, files, "1.1")).toEqual([]);
    expect(codesOf(xml("a"), main, files, "1.1")).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codesOf(xml("b"), main, files, "1.1")).toEqual(["ATTRIBUTE_INVALID"]);
  });

  it("is an extension of ##other by that of another namespace", () => {
    const wildcard = '<xs:anyAttribute namespace="##other" processContents="skip"/>';
    const extension = `<xs:complexContent><xs:extension base="b:t">${wildcard}</xs:extension></xs:complexContent>`;
    const main = schema("a", imports("b") + element("r", "", holding(extension)));
    const files = {
      "b.xsd": schema("b", `<xs:complexType name="t">${wildcard}</xs:complexType>`),
    };
    for (const version of ["1.0", "1.1"] as const) {
      const xml = '<r xmlns="urn:a" xmlns:a="urn:a" xmlns:b="urn:b" a:x="1" b:x="1"/>';
      expect(codesOf(xml, main, files, version)).toEqual([]);
      expect(codesOf('<r xmlns="urn:a" x="1"/>', main, files, version)).toEqual([
        "ATTRIBUTE_INVALID",
      ]);
    }
  });
});

describe("resolveSchema in XSD 1.1", () => {
  it("lets a schema refer to xsi:type without an xs:import", () => {
    const main = schema(
      "a",
      element("r", "", holding('<xs:attribute ref="xsi:type"/>')),
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    );
    expect(codesOf('<r xmlns="urn:a"/>', main, {}, "1.1")).toEqual([]);
    expect(codesOf("<x/>", main.replace("xsi:type", "xsi:no"), {}, "1.1")).toEqual(INVALID);
  });
});
