import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';

const errorsOf = (xml: string, xsd: string, xsdVersion: "1.0" | "1.1" = "1.1") =>
  new Checkr({ xsdVersion }).validate(xml, xsd).errors;

const codesOf = (...input: [xml: string, xsd: string]): string[] =>
  errorsOf(...input).map(({ code }) => code);

const schema = (body: string, attributes = ""): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;

const INVALID = ["SCHEMA_INVALID"];
const MISMATCH = ["TYPE_MISMATCH"];

const alternative = (test: string, type: string): string =>
  `<xs:alternative test="${test}" type="${type}"/>`;
const otherwise = (type: string): string => `<xs:alternative type="${type}"/>`;

/** A type with a value, next to any attribute. */
const valued = (name: string, base: string, attributes = ""): string => `
  <xs:complexType name="${name}"><xs:simpleContent><xs:extension base="${base}">
    ${attributes}<xs:anyAttribute processContents="lax"/>
  </xs:extension></xs:simpleContent></xs:complexType>`;

const TYPES = valued("int", "xs:int") + valued("date", "xs:date") + valued("id", "xs:ID");

/** An element `r` with this content after its type, and the types `int`, `date` and `id`. */
const element = (content: string, attributes = "", more = ""): string =>
  schema(`<xs:element name="r" ${attributes}>${content}</xs:element>${TYPES}${more}`);

const KINDS = alternative("@kind='int'", "int") + alternative("@kind='date'", "date");

describe("xs:alternative", () => {
  it("validates elements with one name each by its own type", () => {
    const part = (name: string, child: string) => `
      <xs:complexType name="${name}"><xs:complexContent><xs:extension base="Item">
        <xs:sequence><xs:element name="${child}" type="xs:string"/></xs:sequence>
      </xs:extension></xs:complexContent></xs:complexType>`;
    const xsd = schema(`
      <xs:element name="items"><xs:complexType><xs:sequence>
        <xs:element name="item" type="Item" maxOccurs="unbounded">
          ${alternative("@kind='book'", "Book")}${alternative("@kind='film'", "Film")}
        </xs:element>
      </xs:sequence></xs:complexType></xs:element>
      <xs:complexType name="Item"><xs:attribute name="kind"/></xs:complexType>
      ${part("Book", "author")}${part("Film", "director")}`);
    const items = (...children: string[]): string => {
      const [book, film, other] = children;
      return `<items><item kind="book">${book}</item><item kind="film">${film}</item><item kind="x">${other}</item></items>`;
    };
    expect(codesOf(items("<author/>", "<director/>", ""), xsd)).toEqual([]);
    const unexpected = errorsOf(items("<director/>", "<author/>", "<author/>"), xsd)
      .filter(({ code }) => code === "UNEXPECTED_ELEMENT")
      .map(({ element }) => element);
    expect(unexpected).toEqual(["director", "author", "author"]);
  });

  it("takes the first that holds, then the default, then the declared type", () => {
    const first = element(alternative("@a", "int") + KINDS);
    expect(codesOf('<r a="1" kind="date">1</r>', first)).toEqual([]);
    expect(codesOf('<r kind="date">1</r>', first)).toEqual(MISMATCH);
    expect(codesOf("<r><any/></r>", first)).toEqual([]);
    const withDefault = element(KINDS + otherwise("int"));
    expect(codesOf("<r>1</r>", withDefault)).toEqual([]);
    expect(codesOf("<r>x</r>", withDefault)).toEqual(MISMATCH);
  });

  it("is a mistake in XSD 1.0", () => {
    expect(
      errorsOf("<r/>", element(KINDS.replace('type="int"', 'type="none"')), "1.0"),
    ).toMatchObject([
      { code: "SCHEMA_INVALID", actual: "xs:alternative" },
      { code: "SCHEMA_INVALID", actual: "xs:alternative" },
    ]);
    const inheritable = schema('<xs:attribute name="a" inheritable="true"/>');
    expect(errorsOf("<r/>", inheritable, "1.0")).toMatchObject([
      { code: "SCHEMA_INVALID", actual: "inheritable" },
    ]);
  });

  it("takes a type in place, and follows a ref", () => {
    const inline = `<xs:alternative test="@a">
      <xs:simpleType><xs:restriction base="xs:string"><xs:length value="2"/></xs:restriction></xs:simpleType>
    </xs:alternative>`;
    const root = `<xs:element name="root"><xs:complexType><xs:sequence>
      <xs:element ref="r"/></xs:sequence></xs:complexType></xs:element>`;
    const xsd = element(inline + otherwise("int"), "", root);
    expect(codesOf("<root><r>1</r></root>", xsd)).toEqual([]);
    expect(codesOf("<root><r>x</r></root>", xsd)).toEqual(MISMATCH);
    expect(codesOf('<root><r a="">abc</r></root>', xsd)).toContain("RANGE_VIOLATION");
  });

  it("takes an error in a test for one that does not hold", () => {
    const xsd = element(alternative("xs:int(@a) gt 0", "int") + otherwise("date"));
    expect(codesOf('<r a="1">1</r>', xsd)).toEqual([]);
    expect(codesOf('<r a="x">2020-01-01</r>', xsd)).toEqual([]);
  });

  it.each([
    "not(* or text()) and string() = ''",
    "empty(..) and . is root()",
    ". instance of element(r, xs:untyped)",
    "@n instance of attribute(*, xs:untypedAtomic) and @n = 7.0 and not(@n = '7.0')",
    "count(@*) = 1",
    "in-scope-prefixes(.) = 'p'",
  ])("sees only the element and its attributes, without types: %s", (test) => {
    const xsd = element(alternative(test, "int") + otherwise("xs:error"));
    expect(codesOf('<r xmlns:p="urn:p" n="7">1</r>', xsd)).toEqual([]);
  });

  it("applies xpathDefaultNamespace", () => {
    const xsd = (attribute: string) =>
      schema(
        `<xs:element name="r"><xs:alternative test="self::r" type="xs:int" ${attribute}/></xs:element>`,
        'targetNamespace="urn:a"',
      );
    const own = 'xpathDefaultNamespace="##targetNamespace"';
    expect(codesOf('<r xmlns="urn:a">x</r>', xsd(own))).toEqual(MISMATCH);
    expect(codesOf('<r xmlns="urn:a">x</r>', xsd(""))).toEqual([]);
  });

  it("rejects an element of type xs:error, also when it is nil", () => {
    const xsd = element(alternative("@bad", "xs:error"), 'nillable="true"');
    expect(codesOf("<r/>", xsd)).toEqual([]);
    for (const xml of ['<r bad=""/>', '<r bad="">x</r>', `<r bad="" ${XSI} xsi:nil="true"/>`])
      expect(codesOf(xml, xsd)).toEqual(MISMATCH);
  });

  it("lets an xsi:type only name a type that derives from the chosen one", () => {
    const sub = (block = "") =>
      schema(`<xs:element name="r">${alternative("@kind", "int")}</xs:element>
        ${valued("other", "xs:int")}${valued("int", "xs:int").replace("name", `${block} name`)}
        <xs:complexType name="sub"><xs:simpleContent><xs:extension base="int"/></xs:simpleContent></xs:complexType>`);
    const typed = (type: string, attributes = 'kind="int"') =>
      `<r ${XSI} xsi:type="${type}" ${attributes}>1</r>`;
    expect(codesOf(typed("sub"), sub())).toEqual([]);
    expect(codesOf(typed("other"), sub())).toEqual(MISMATCH);
    expect(codesOf(typed("other", ""), sub())).toEqual([]);
    expect(codesOf(typed("sub"), sub('block="extension"'))).toEqual(["DERIVATION_BLOCKED"]);
  });

  it("records the chosen type for an xs:ID and an identity constraint", () => {
    const root = (content: string) => `<xs:element name="root"><xs:complexType><xs:sequence>
        <xs:element ref="r" maxOccurs="unbounded"/></xs:sequence></xs:complexType>${content}</xs:element>`;
    const key = (name: string, kind: string, more = "") =>
      `<xs:${kind} name="${name}" ${more}><xs:selector xpath="r"/><xs:field xpath="${name}"/></xs:${kind}>`;
    // An xs:ID belongs to the parent, so each has one of its own
    const roots = `<xs:element name="roots"><xs:complexType><xs:sequence>
        <xs:element ref="root" maxOccurs="unbounded"/></xs:sequence></xs:complexType></xs:element>`;
    const ids = element(alternative("@kind='id'", "id"), "", root("") + roots);
    const two = (attributes: string) =>
      `<roots>${`<root><r ${attributes}>a</r></root>`.repeat(2)}</roots>`;
    expect(codesOf(two(""), ids)).toEqual([]);
    expect(codesOf(two('kind="id"'), ids)).toHaveLength(1);

    const withRefs = valued("target", "xs:string", '<xs:attribute name="key" type="xs:int"/>');
    const source = valued("source", "xs:string", '<xs:attribute name="to" type="xs:decimal"/>');
    const xsd = element(
      alternative("@key", "target") + alternative("@to", "source"),
      "",
      withRefs +
        source +
        root(key("@key", "unique").replace('name="@key"', 'name="k"')).replace(
          "</xs:unique>",
          `</xs:unique>${key("@to", "keyref", 'refer="k"').replace('name="@to"', 'name="f"')}`,
        ),
    );
    expect(codesOf('<root><r key="1"/><r to="1.0"/></root>', xsd)).toEqual([]);
    expect(codesOf('<root><r key="1"/><r to="2"/></root>', xsd)).toHaveLength(1);
  });
});

describe("inheritable attributes", () => {
  const attribute = (more: string) => `<xs:attribute name="kind" ${more}/>`;
  /** `root` has the attribute, `mid` may have another one, and `r` chooses by it. */
  const nested = (rootAttribute: string, midAttribute = attribute(""), more = ""): string => {
    const around = (name: string, child: string, declared: string) =>
      `<xs:element name="${name}"><xs:complexType><xs:sequence>${child}</xs:sequence>${declared}</xs:complexType></xs:element>`;
    return element(
      KINDS,
      "",
      around("root", '<xs:element ref="mid"/>', rootAttribute) +
        around("mid", '<xs:element ref="r" maxOccurs="2"/>', midAttribute) +
        more,
    );
  };
  const INHERITABLE = attribute('inheritable="true"');
  const NOT_A_DATE = "<r>1</r>";

  it("are seen from any depth, unless the element has its own", () => {
    const xsd = nested(INHERITABLE);
    const xml = (r: string) => `<root kind="date"><mid>${r}</mid></root>`;
    expect(codesOf(xml(NOT_A_DATE), xsd)).toEqual(MISMATCH);
    expect(codesOf(xml('<r kind="int">1</r>'), xsd)).toEqual([]);
    expect(codesOf(xml(NOT_A_DATE), nested(attribute("")))).toEqual([]);
  });

  it("are hidden by a nearer one, if that is inheritable too", () => {
    const xml = `<root kind="date"><mid kind="int">${NOT_A_DATE}</mid></root>`;
    expect(codesOf(xml, nested(INHERITABLE, INHERITABLE))).toEqual([]);
    expect(codesOf(xml, nested(INHERITABLE))).toEqual(MISMATCH);
  });

  it("do not reach the next element", () => {
    const xsd = nested("", "", "").replace(
      '<xs:element ref="r" maxOccurs="2"/>',
      `<xs:element name="s"><xs:complexType>${INHERITABLE}</xs:complexType></xs:element><xs:element ref="r"/>`,
    );
    expect(codesOf(`<root><mid><s kind="date"/>${NOT_A_DATE}</mid></root>`, xsd)).toEqual([]);
  });

  it("can have a default, and come from a declaration that a ref may overrule", () => {
    const xml = `<root><mid>${NOT_A_DATE}</mid></root>`;
    expect(codesOf(xml, nested(attribute('inheritable="true" default="date"')))).toEqual(MISMATCH);
    const global = attribute('inheritable="true" default="date"');
    const ref = (more = "") => `<xs:attribute ref="kind" ${more}/>`;
    expect(codesOf(xml, nested(ref(), "", global))).toEqual(MISMATCH);
    expect(codesOf(xml, nested(ref('inheritable="false"'), "", global))).toEqual([]);
  });

  it("stay so in a restriction", () => {
    const xsd = (more: string) =>
      schema(`<xs:element name="r" type="t"/>
        <xs:complexType name="t">${INHERITABLE}</xs:complexType>
        <xs:complexType name="u"><xs:complexContent><xs:restriction base="t">
          ${attribute(more)}
        </xs:restriction></xs:complexContent></xs:complexType>`);
    expect(codesOf("<r/>", xsd('inheritable="1"'))).toEqual([]);
    expect(codesOf("<r/>", xsd(""))).toEqual(INVALID);
  });
});

describe("the alternatives in a schema", () => {
  it.each([
    ["a default before another", element(otherwise("int") + KINDS)],
    ["no type", element('<xs:alternative test="@a"/>')],
    ["a type that does not exist", element(alternative("@a", "none"))],
    ["a wrong expression", element(alternative("@a =", "int"))],
    ["$value", element(alternative("$value = 1", "int"))],
    ["a type that does not derive from the declared one", element(KINDS, 'type="int"')],
    [
      "a type that the element blocks",
      element(alternative("@a", "int"), 'type="xs:int" block="extension"'),
    ],
    [
      "a ref",
      element(
        "",
        "",
        `<xs:group name="g"><xs:sequence><xs:element ref="r">${KINDS}</xs:element></xs:sequence></xs:group>`,
      ),
    ],
    ["an xs:NOTATION", element(alternative("@a", "xs:NOTATION"))],
  ])("cannot have %s", (_, xsd) => {
    expect(codesOf("<r/>", xsd)).toEqual(INVALID);
  });

  it("allows xs:error, and a type that derives from the declared one", () => {
    const xsd = element(alternative("@a", "int") + otherwise("xs:error"), 'type="xs:int"');
    expect(codesOf('<r a="">1</r>', xsd)).toEqual([]);
  });

  const local = (content: string) => `<xs:element name="a" type="xs:int">${content}</xs:element>`;
  const sequence = (...parts: string[]) => `<xs:sequence>${parts.join("")}</xs:sequence>`;
  const typed = (content: string, more = "") =>
    element("", 'type="t"', `<xs:complexType name="t">${content}</xs:complexType>${more}`);
  const ONE = alternative("@k = 1", "int");
  const XML = "<r><a>1</a><a>1</a></r>";

  it("are the same for two elements with one name", () => {
    expect(codesOf(XML, typed(sequence(local(ONE), local(alternative("@k=1", "int")))))).toEqual(
      [],
    );
    expect(codesOf(XML, typed(sequence(local(ONE), local(ONE + otherwise("xs:int")))))).toEqual([]);
    for (const other of ["", alternative("@k = 2", "int"), ONE + otherwise("int")])
      expect(codesOf(XML, typed(sequence(local(ONE), local(other))))).toEqual(INVALID);
  });

  it("are the same for an element and the global one that a wildcard next to it accepts", () => {
    const xsd = (processContents: string) =>
      typed(sequence(local(ONE), `<xs:any processContents="${processContents}"/>`), local(""));
    expect(codesOf(XML, xsd("lax"))).toEqual(INVALID);
    expect(codesOf(XML, xsd("skip"))).toEqual([]);
  });

  it("are the same in a restriction", () => {
    const xsd = (content: string) =>
      typed(
        sequence(local(ONE)),
        `<xs:complexType name="u"><xs:complexContent><xs:restriction base="t">
          ${sequence(local(content))}
        </xs:restriction></xs:complexContent></xs:complexType>`,
      );
    expect(codesOf("<r><a>1</a></r>", xsd(ONE))).toEqual([]);
    expect(codesOf("<r><a>1</a></r>", xsd(""))).toEqual(INVALID);
  });
});

describe("the prefix of an xs:QName in a document", () => {
  const xsd = schema(`<xs:element name="r"><xs:complexType><xs:simpleContent>
    <xs:extension base="xs:QName"><xs:attribute name="a" type="xs:QName"/></xs:extension>
  </xs:simpleContent></xs:complexType></xs:element>`);

  it("must be declared in XSD 1.1", () => {
    expect(codesOf('<r xmlns:p="urn:p" a="p:x">p:y</r>', xsd)).toEqual([]);
    expect(errorsOf('<r a="p:x">p:y</r>', xsd)).toMatchObject([
      { code: "ATTRIBUTE_INVALID", actual: "p:x" },
      { code: "TYPE_MISMATCH", actual: "p:y" },
    ]);
    expect(errorsOf('<r a="p:x">p:y</r>', xsd, "1.0")).toEqual([]);
  });
});
