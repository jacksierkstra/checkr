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

describe("an included schema", () => {
  const include = (location: string) => `<xs:include schemaLocation="${location}"/>`;
  const INT = '<xs:simpleType name="t"><xs:restriction base="xs:int"/></xs:simpleType>';
  const r = (value: string, name = "a") => `<r xmlns="urn:${name}">${value}</r>`;
  const plain = (body: string, attributes = "") =>
    `<xs:schema ${XS} ${attributes}>${body}</xs:schema>`;

  it("adds its declarations, in a chain and a circle", () => {
    const main = schema("a", include("x/1.xsd") + element("r", 'type="a:t"'));
    const files = {
      "x/1.xsd": schema("a", include("2.xsd") + include("../main.xsd")),
      "x/2.xsd": schema("a", INT + element("s", 'type="a:t"')),
      "main.xsd": main,
    };
    expect(codesOf(r("1"), main, files)).toEqual([]);
    expect(codesOf(r("x"), main, files)).toEqual(["TYPE_MISMATCH"]);
    expect(codesOf('<s xmlns="urn:a">x</s>', main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("gives what the same schema in one document gives", () => {
    const list = element("r", "", holding(sequence(element("i", 'type="a:t" maxOccurs="2"'))));
    const whole = schema("a", list + INT);
    const main = schema("a", include("t.xsd") + list);
    for (const content of ["", "<i>1</i>", "<i>x</i>", "<i/><i/><i/>", "<j/>"]) {
      const xml = `<a:r xmlns:a="urn:a">${content}</a:r>`;
      expect(validate(xml, main, { "t.xsd": schema("a", INT) })).toEqual(validate(xml, whole, {}));
    }
  });

  it("gets the namespace of each schema that includes it, when it has none", () => {
    const shared = plain(
      INT + element("r", 'type="t"') + element("s", "", holding(sequence('<xs:element ref="r"/>'))),
    );
    const main = schema("a", imports("b") + include("s.xsd") + element("q", 'type="a:t"'));
    const files = { "b.xsd": schema("b", include("s.xsd")), "s.xsd": shared };
    for (const name of ["a", "b"]) {
      expect(codesOf(r("1", name), main, files)).toEqual([]);
      expect(codesOf(r("x", name), main, files)).toEqual(["TYPE_MISMATCH"]);
      expect(codesOf(`<s xmlns="urn:${name}"><r>1</r></s>`, main, files)).toEqual([]);
    }
    expect(codesOf("<r>1</r>", main, files)).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("gets that namespace through another one without", () => {
    const files = {
      "1.xsd": plain(include("2.xsd") + element("r", 'type="t"')),
      "2.xsd": plain(INT),
    };
    expect(codesOf(r("x"), schema("a", include("1.xsd")), files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("keeps an unqualified element and the key of an adopted schema in place", () => {
    const keyed = plain(
      element(
        "r",
        "",
        holding(sequence(element("i", 'type="xs:int" maxOccurs="9"'))) +
          '<xs:key name="k"><xs:selector xpath="i"/><xs:field xpath="."/></xs:key>' +
          '<xs:keyref name="f" refer="k"><xs:selector xpath="i"/><xs:field xpath="."/></xs:keyref>',
      ),
    );
    const main = schema("a", include("k.xsd"));
    const xml = (items: string) => `<a:r xmlns:a="urn:a">${items}</a:r>`;
    expect(codesOf(xml("<i>1</i><i>2</i>"), main, { "k.xsd": keyed })).toEqual([]);
    expect(codesOf(xml("<i>1</i><i>1</i>"), main, { "k.xsd": keyed })).toHaveLength(1);
  });

  it("can also be imported as it is", () => {
    const main = schema("a", include("s.xsd") + '<xs:import schemaLocation="s.xsd"/>');
    const files = { "s.xsd": plain(element("r", 'type="xs:int"')) };
    for (const xml of ["<r>x</r>", r("x")])
      expect(codesOf(xml, main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("may not have another target namespace, be something else, or declare a name again", () => {
    const main = schema("a", include("o.xsd") + INT);
    expect(codesOf("<x/>", main, { "o.xsd": schema("b", "") })).toEqual(INVALID);
    expect(codesOf("<x/>", main, { "o.xsd": "<o/>" })).toContain("SCHEMA_INVALID");
    expect(codesOf("<x/>", main, { "o.xsd": schema("a", INT) })).toEqual(INVALID);
    expect(codesOf("<x/>", schema("", include("o.xsd")), { "o.xsd": schema("b", "") })).toEqual(
      INVALID,
    );
  });

  it("is not there when the caller does not supply it, and what it may declare is not checked", () => {
    const main = schema(
      "a",
      include("o.xsd") + element("r", 'type="a:t"') + element("s", 'type="xs:int"'),
    );
    expect(codesOf(r("x"), main, {})).toEqual([]);
    expect(codesOf('<s xmlns="urn:a">x</s>', main, {})).toEqual(["TYPE_MISMATCH"]);
    const wrong = main.replace("a:t", "no");
    expect(codesOf("<x/>", wrong, {})).toEqual(INVALID);
  });

  it("counts once when two documents include it", () => {
    const main = schema("a", include("1.xsd") + include("2.xsd"));
    const files = {
      "1.xsd": schema("a", include("t.xsd")),
      "2.xsd": plain(include("./t.xsd")),
      "t.xsd": plain(INT + element("r", 'type="t"')),
    };
    expect(codesOf(r("x"), main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("keeps its own defaultAttributes and xs:defaultOpenContent in 1.1", () => {
    const open = '<xs:defaultOpenContent><xs:any processContents="skip"/></xs:defaultOpenContent>';
    const group =
      '<xs:attributeGroup name="g"><xs:attribute name="x" use="required"/></xs:attributeGroup>';
    const type = (name: string) => element(name, "", holding(sequence(element("e", ""))));
    const main = schema("a", include("o.xsd") + type("r"));
    const files = { "o.xsd": plain(open + group + type("s"), 'defaultAttributes="g"') };
    const xml = (name: string, attribute: string, more: string) =>
      `<a:${name} xmlns:a="urn:a" ${attribute}><e/>${more}</a:${name}>`;
    expect(codesOf(xml("s", 'x="1"', "<z/>"), main, files, "1.1")).toEqual([]);
    expect(codesOf(xml("s", "", ""), main, files, "1.1")).toEqual(["ATTRIBUTE_MISSING"]);
    expect(codesOf(xml("r", "", ""), main, files, "1.1")).toEqual([]);
    expect(codesOf(xml("r", "", "<z/>"), main, files, "1.1")).toHaveLength(1);
  });
});

describe("a redefined schema", () => {
  const redefine = (body: string, location = "o.xsd") =>
    `<xs:redefine schemaLocation="${location}">${body}</xs:redefine>`;
  const simple = (facets: string, base = "a:t") =>
    `<xs:simpleType name="t"><xs:restriction base="${base}">${facets}</xs:restriction></xs:simpleType>`;
  const complex = (method: string, content: string, base = "a:c") =>
    `<xs:complexType name="c"><xs:complexContent><xs:${method} base="${base}">${content}</xs:${method}></xs:complexContent></xs:complexType>`;
  const local = (name: string, attributes = "") => `<xs:element name="${name}" ${attributes}/>`;
  const group = (content: string) => `<xs:group name="g">${content}</xs:group>`;
  const attributes = (content: string) =>
    `<xs:attributeGroup name="h">${content}</xs:attributeGroup>`;
  const attribute = (name: string, more = "") => `<xs:attribute name="${name}" ${more}/>`;
  const r = (content: string, attribute = "") =>
    `<a:r xmlns:a="urn:a" ${attribute}>${content}</a:r>`;

  const INT = schema(
    "a",
    simple('<xs:minInclusive value="1"/>', "xs:int") + element("r", 'type="a:t"'),
  );
  const TYPE = schema(
    "a",
    `<xs:complexType name="c">${sequence(local("x") + local("y", 'minOccurs="0"'))}</xs:complexType>` +
      element("r", 'type="a:c"'),
  );
  const GROUPS = schema(
    "a",
    group(sequence(local("x") + local("y", 'minOccurs="0"'))) +
      attributes(attribute("p", 'use="required"') + attribute("q")) +
      element("r", "", holding('<xs:group ref="a:g"/><xs:attributeGroup ref="a:h"/>')),
  );
  const codes = (xml: string, body: string, o: string, version?: Version) =>
    codesOf(xml, schema("a", redefine(body)), { "o.xsd": o }, version);

  it("uses the new simple type, which derives from the old one, for its own elements", () => {
    const body = simple('<xs:maxInclusive value="9"/>');
    expect(codes(r("5"), body, INT)).toEqual([]);
    for (const value of ["0", "10", "x"]) expect(codes(r(value), body, INT)).toHaveLength(1);
  });

  it("uses the new complex type, as an extension or a restriction", () => {
    const more = complex("extension", sequence(local("z")));
    expect(codes(r("<x/><z/>"), more, TYPE)).toEqual([]);
    expect(codes(r("<x/>"), more, TYPE)).toHaveLength(1);
    const less = complex("restriction", sequence(local("x")));
    expect(codes(r("<x/>"), less, TYPE)).toEqual([]);
    expect(codes(r("<x/><y/>"), less, TYPE)).toHaveLength(1);
    expect(codes(r("<x/>"), complex("restriction", sequence(local("z"))), TYPE)).toEqual(INVALID);
  });

  it("uses the new type for an xsi:type", () => {
    const xsi = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="a:t"';
    const any = INT.replace('name="r" type="a:t"', 'name="r" type="xs:int"');
    expect(codes(r("10", xsi), simple('<xs:maxInclusive value="9"/>'), any)).toHaveLength(1);
  });

  it.each<Version>(["1.0", "1.1"])(
    "uses a group that holds the old one or restricts it in %s",
    (version) => {
      const check = (xml: string, body: string) => codes(xml, body, GROUPS, version);
      const more = group(sequence('<xs:group ref="a:g"/>' + local("z")));
      expect(check(r("<x/><z/>", 'p="1"'), more)).toEqual([]);
      expect(check(r("<x/>", 'p="1"'), more)).toHaveLength(1);
      const less = group(sequence(local("x")));
      expect(check(r("<x/>", 'p="1"'), less)).toEqual([]);
      expect(check(r("<x/><y/>", 'p="1"'), less)).toHaveLength(1);
      expect(check(r("<x/>", 'p="1"'), group(sequence(local("z"))))).toEqual(INVALID);
    },
  );

  it("may have a group with itself in an element of that group", () => {
    const inner = element("x", "", holding('<xs:group ref="a:g" minOccurs="0"/>'));
    const any = GROUPS.replace(local("x"), '<xs:any processContents="skip"/>');
    const body = group(sequence(inner));
    expect(codes(r("<x><x/></x>", 'p="1"'), body, any)).toEqual([]);
    expect(codes(r("<x><z/></x>", 'p="1"'), body, any)).toHaveLength(1);
  });

  it.each<Version>(["1.0", "1.1"])(
    "uses an attribute group that holds the old one or restricts it in %s",
    (version) => {
      const check = (given: string, body: string) =>
        codes(r("<x/>", given), attributes(body), GROUPS, version);
      const self = '<xs:attributeGroup ref="a:h"/>';
      expect(check('p="1" q="1" s="1"', self + attribute("s"))).toEqual([]);
      expect(check('s="1"', self + attribute("s"))).toEqual(["ATTRIBUTE_MISSING"]);
      expect(check('p="1" q="1"', attribute("p", 'use="required"'))).toHaveLength(1);
      expect(check('p="1"', attribute("p"))).toEqual(INVALID);
      expect(check('p="1"', attribute("q"))).toEqual(INVALID);
      expect(check('p="1"', attribute("p", 'use="required"') + attribute("s"))).toEqual(INVALID);
    },
  );

  it.each([
    ["a type that does not exist", simple("").replace('"t"', '"u"').replace("a:t", "a:u")],
    ["a type that derives from another", simple("", "xs:int")],
    ["a type that is a list", '<xs:simpleType name="t"><xs:list itemType="a:t"/></xs:simpleType>'],
    ["a complex type without a base", `<xs:complexType name="t">${sequence("")}</xs:complexType>`],
    ["a group that does not exist", group(sequence(""))],
    ["an attribute group that does not exist", attributes("")],
  ])("may not have %s", (_, body) => {
    expect(codes("<x/>", body, INT)).toEqual(INVALID);
  });

  it("may not have a group that holds itself more than once", () => {
    const self = (more = "") => `<xs:group ref="a:g" ${more}/>`;
    for (const content of [self() + self(), self('minOccurs="0"'), self('maxOccurs="2"')])
      expect(codes("<x/>", group(sequence(content)), GROUPS)).toContain("SCHEMA_INVALID");
  });

  it("can be redefined again, and each version derives from the one before", () => {
    const main = schema("a", redefine(simple('<xs:maxInclusive value="5"/>'), "m.xsd"));
    const files = {
      "m.xsd": schema("a", '<xs:include schemaLocation="n.xsd"/>'),
      "n.xsd": schema("a", redefine(simple('<xs:maxInclusive value="9"/>'))),
      "o.xsd": INT,
    };
    expect(codesOf(r("5"), main, files)).toEqual([]);
    for (const value of ["0", "6"]) expect(codesOf(r(value), main, files)).toHaveLength(1);
    const wider = main.replace('value="5"', 'value="10"');
    expect(codesOf(r("5"), wider, files)).toEqual(INVALID);
  });

  it("may not be redefined by two schemas, nor by itself through another one", () => {
    const body = redefine(simple(""));
    const two = schema("a", body + '<xs:include schemaLocation="m.xsd"/>');
    expect(codesOf("<x/>", two, { "o.xsd": INT, "m.xsd": schema("a", body + "<!-- -->") })).toEqual(
      INVALID,
    );
    const circle = schema("a", redefine(simple(""), "main.xsd") + simple("", "xs:int"));
    const main = schema("a", body);
    expect(codesOf("<x/>", main, { "o.xsd": circle, "main.xsd": main })).toContain(
      "SCHEMA_INVALID",
    );
  });

  it("can redefine something else in the schema that redefines it", () => {
    const main = schema(
      "a",
      redefine(simple('<xs:maxInclusive value="9"/>')) + group(sequence(local("x"))),
    );
    const other = INT.replace(
      "<xs:simpleType",
      `${redefine(group(sequence(local("x"))), "main.xsd")}<xs:simpleType`,
    );
    const files = { "o.xsd": other, "main.xsd": main };
    expect(codesOf(r("9"), main, files)).toEqual([]);
    expect(codesOf(r("10"), main, files)).toHaveLength(1);
  });

  it("gets the namespace of the schema that redefines it, when it has none", () => {
    const plain = `<xs:schema ${XS}>${simple("", "xs:int")}${element("r", 'type="t"')}</xs:schema>`;
    const body = simple('<xs:maxInclusive value="9"/>');
    expect(codes(r("9"), body, plain)).toEqual([]);
    expect(codes(r("10"), body, plain)).toHaveLength(1);
  });

  it("keeps the defaults of its own schema, and the redefinition those of the other", () => {
    const main = schema(
      "a",
      redefine(complex("extension", sequence(local("z")))),
      'elementFormDefault="qualified"',
    );
    expect(codesOf(r("<x/><a:z/>"), main, { "o.xsd": TYPE })).toEqual([]);
    expect(codesOf(r("<x/><z/>"), main, { "o.xsd": TYPE })).toContain("UNEXPECTED_ELEMENT");
  });

  it("may only be left out when nothing in it is redefined", () => {
    const annotation = "<xs:annotation/>";
    expect(codesOf("<r/>", schema("a", redefine(annotation)), {})).toEqual(["UNEXPECTED_ELEMENT"]);
    expect(codesOf("<r/>", schema("a", redefine(simple(""))), {})).toEqual(INVALID);
    const rest = schema("a", '<xs:include schemaLocation="none.xsd"/>');
    expect(codes("<r/>", simple(""), rest)).toEqual(["UNEXPECTED_ELEMENT"]);
  });

  it("is skipped without resolveSchema", () => {
    const main = schema("a", redefine(simple("")) + element("r", 'type="a:t"'));
    expect(new Checkr().validate(r("x"), main).errors).toEqual([]);
  });
});

describe("an overridden schema", () => {
  const override = (body: string, location = "o.xsd") =>
    `<xs:override schemaLocation="${location}">${body}</xs:override>`;
  const include = (location: string) => `<xs:include schemaLocation="${location}"/>`;
  const type = (base: string, name = "t") =>
    `<xs:simpleType name="${name}"><xs:restriction base="xs:${base}"/></xs:simpleType>`;
  const r = (content: string, attribute = "") =>
    `<a:r xmlns:a="urn:a" ${attribute}>${content}</a:r>`;
  const codes = (xml: string, xsd: string, files: Files) => codesOf(xml, xsd, files, "1.1");

  const INT = schema("a", type("int") + element("r", 'type="a:t"'));

  it("uses a type that need not derive from the old one, for its own elements", () => {
    const main = schema("a", override(type("date")));
    expect(codes(r("2027-01-02"), main, { "o.xsd": INT })).toEqual([]);
    expect(codes(r("1"), main, { "o.xsd": INT })).toEqual(["TYPE_MISMATCH"]);
  });

  it.each([
    ["an element", element("x", 'type="xs:date"')],
    [
      "a group",
      `<xs:group name="g">${sequence('<xs:element name="x" type="xs:date" form="unqualified"/>')}</xs:group>`,
    ],
    [
      "a complex type",
      `<xs:complexType name="c">${sequence('<xs:element name="x" type="xs:date"/>')}</xs:complexType>`,
    ],
  ])("can replace %s", (_, body) => {
    const other = schema(
      "a",
      `<xs:group name="g">${sequence('<xs:element ref="a:x"/>')}</xs:group>` +
        `<xs:complexType name="c"><xs:group ref="a:g"/></xs:complexType>` +
        element("x", 'type="xs:int"') +
        element("r", 'type="a:c"'),
    );
    const [open, close] = body.startsWith("<xs:element") ? ["a:x", "a:x"] : ["x", "x"];
    const xml = (value: string) => r(`<${open}>${value}</${close}>`);
    const main = schema("a", override(body));
    expect(codes(xml("2027-01-02"), main, { "o.xsd": other })).toEqual([]);
    expect(codes(xml("1"), main, { "o.xsd": other })).toHaveLength(1);
  });

  it("can replace an attribute and an attribute group", () => {
    const attribute = (base: string) => `<xs:attribute name="p" type="xs:${base}"/>`;
    const group = (name: string) =>
      `<xs:attributeGroup name="h"><xs:attribute name="${name}"/></xs:attributeGroup>`;
    const uses = '<xs:attribute ref="a:p"/><xs:attributeGroup ref="a:h"/>';
    const other = schema("a", attribute("int") + group("q") + element("r", "", holding(uses)));
    const main = schema("a", override(attribute("date") + group("s")));
    expect(codes(r("", 'a:p="2027-01-02" s=""'), main, { "o.xsd": other })).toEqual([]);
    expect(codes(r("", 'a:p="1" q=""'), main, { "o.xsd": other })).toHaveLength(2);
  });

  it("ignores what replaces nothing, such as a simple type for a complex one", () => {
    const main = schema(
      "a",
      override(type("date", "u") + `<xs:complexType name="t"/>` + element("n", 'type="a:none"')),
    );
    expect(codes(r("1"), main, { "o.xsd": INT })).toEqual([]);
    const uses = main.replace("</xs:schema>", `${element("v", 'type="a:u"')}</xs:schema>`);
    expect(codes(r("1"), uses, { "o.xsd": INT })).toEqual(INVALID);
  });

  it("also replaces in the schemas that the other one includes or overrides, and goes before those", () => {
    const main = schema("a", override(type("date"), "m.xsd"));
    for (const between of [include("o.xsd"), override(""), override(type("boolean"))]) {
      const files = { "m.xsd": schema("a", between), "o.xsd": INT };
      expect(codes(r("2027-01-02"), main, files)).toEqual([]);
      for (const value of ["1", "true"]) expect(codes(r(value), main, files)).toHaveLength(1);
    }
  });

  it("replaces a redefinition, but nothing in the schema that is redefined", () => {
    const self =
      '<xs:simpleType name="t"><xs:restriction base="a:t"><xs:minInclusive value="5"/></xs:restriction></xs:simpleType>';
    const files = {
      "m.xsd": schema("a", `<xs:redefine schemaLocation="o.xsd">${self}</xs:redefine>`),
      "o.xsd": INT,
    };
    const main = schema(
      "a",
      override(self.replace('"5"', '"3"') + element("r", 'type="xs:date"'), "m.xsd"),
    );
    expect(codes(r("3"), main, files)).toEqual([]);
    expect(codes(r("2"), main, files)).toHaveLength(1);
    expect(codes("<x/>", schema("a", override(type("int"), "m.xsd")), files)).toEqual(INVALID);
  });

  it("gives what it replaces the defaults of the other schema", () => {
    const body = element("r", "", holding(sequence('<xs:element name="x"/>')));
    const other = schema("a", body.replace('"x"', '"y"'), 'elementFormDefault="qualified"');
    const main = schema("a", override(body));
    expect(codes(r("<a:x/>"), main, { "o.xsd": other })).toEqual([]);
    expect(codes(r("<x/>"), main, { "o.xsd": other })).not.toEqual([]);
  });

  it("looks up prefixes and xs:import where the new declaration is written", () => {
    const main = `<xs:schema ${XS} xmlns:z="urn:b" targetNamespace="urn:a">${imports("b")}${override(element("r", 'type="z:t"'))}</xs:schema>`;
    const files = { "o.xsd": INT, "b.xsd": schema("b", type("date")) };
    expect(codes(r("2027-01-02"), main, files)).toEqual([]);
    expect(codes(r("1"), main, files)).toEqual(["TYPE_MISMATCH"]);
  });

  it("gets the namespace of the schema that overrides it, when it has none", () => {
    const plain = `<xs:schema ${XS}>${type("int")}${element("r", 'type="t"')}</xs:schema>`;
    expect(codes(r("2027-01-02"), schema("a", override(type("date"))), { "o.xsd": plain })).toEqual(
      [],
    );
  });

  it("may be in a circle that changes nothing", () => {
    const main = schema("a", override(type("date")));
    const other = INT.replace("<xs:simpleType", `${include("main.xsd")}<xs:simpleType`);
    expect(codes(r("2027-01-02"), main, { "o.xsd": other, "main.xsd": main })).toEqual([]);
    const changed = schema("a", override(type("date")) + type("int", "u"));
    const back = INT.replace(
      "<xs:simpleType",
      `${override(type("date", "u"), "main.xsd")}<xs:simpleType`,
    );
    expect(codes("<x/>", changed, { "o.xsd": back, "main.xsd": changed })).toEqual(INVALID);
  });

  it("may not be used in two ways, nor have a name twice or another namespace", () => {
    const check = (body: string, o = INT) => codes("<x/>", schema("a", body), { "o.xsd": o });
    expect(check(override(type("date")) + include("o.xsd"))).toEqual(INVALID);
    expect(check(override(type("date")) + override(type("time")))).toEqual(INVALID);
    expect(check(override("") + include("o.xsd"))).toEqual(["UNEXPECTED_ELEMENT"]);
    expect(check(override(type("date") + type("time")))).toEqual(INVALID);
    expect(check(override(type("date")), schema("b", ""))).toEqual(INVALID);
  });

  it("is skipped when it is not supplied, with and without resolveSchema", () => {
    const main = schema("a", override(type("int")) + element("r", 'type="a:t"'));
    expect(codes(r("x"), main, {})).toEqual([]);
    expect(new Checkr({ xsdVersion: "1.1" }).validate(r("x"), main).errors).toEqual([]);
  });

  it("does not exist in 1.0", () => {
    expect(codesOf("<x/>", schema("a", override(type("int"))), { "o.xsd": INT })).toEqual(INVALID);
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
