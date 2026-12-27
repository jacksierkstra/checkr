import { Checkr } from "@lib/core/main";
import { XSDElement, XSDSchema } from "@lib/types/xsd";
import { validateIdentityConstraints } from "./identityConstraints";

const parser = new DOMParser();

function parse(xml: string): XMLDocument {
  return parser.parseFromString(xml, "application/xml");
}

describe("validateIdentityConstraints", () => {
  it("reports key/unique violations and invalid keyrefs", () => {
    const schema: XSDSchema = {
      elements: [
        {
          name: "people",
          identityConstraints: [
            { kind: "key", name: "personKey", selector: "person", fields: ["@id"] },
            { kind: "unique", name: "uniqueEmail", selector: "person", fields: ["@email"] },
            {
              kind: "keyref",
              name: "personRef",
              refer: "personKey",
              selector: "person",
              fields: ["@friend"],
            },
          ],
          children: [
            {
              name: "person",
              attributes: [
                { name: "id", type: "xs:string" },
                { name: "email", type: "xs:string" },
                { name: "friend", type: "xs:string" },
              ],
            },
          ],
        } as XSDElement,
      ],
      types: {},
    };

    const xml = parse(
      '<people><person id="a" email="e1" friend="missing"/><person id="a" email="e1"/></people>',
    );
    const errors = validateIdentityConstraints(xml, schema);
    expect(errors.some((e) => e.code === "UNIQUENESS_VIOLATION")).toBe(true);
    expect(errors.some((e) => e.code === "REFERENCE_VIOLATION")).toBe(true);
  });

  it("sees the keys of nested elements with the same constraint, its own values first", () => {
    const g: XSDElement = {
      name: "g",
      identityConstraints: [
        { kind: "key", name: "key", selector: "k", fields: ["@a"] },
        { kind: "keyref", name: "ref", refer: "key", selector: "f", fields: ["@a"] },
      ],
      children: [{ name: "k" }, { name: "f" }],
    };
    g.children?.push(g);
    const codes = (content: string) =>
      validateIdentityConstraints(parse(`<g>${content}</g>`), { elements: [g], types: {} }).map(
        (e) => e.code,
      );
    const twoChildren = '<g><k a="1"/></g><g><k a="1"/></g><f a="1"/>';

    expect(codes('<g><k a="1"/></g><f a="1"/>')).toEqual([]);
    expect(codes(twoChildren)).toEqual(["REFERENCE_VIOLATION"]);
    expect(codes(`<k a="1"/>${twoChildren}`)).toEqual([]);
  });

  describe.each(["native DOMParser", "xmldom, as in Node.js"])("from an XSD, with %s", (dom) => {
    beforeEach(() => {
      if (dom !== "native DOMParser") vi.stubGlobal("DOMParser", undefined);
    });
    afterEach(() => vi.unstubAllGlobals());

    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:s="urn:shop"
        targetNamespace="urn:shop" elementFormDefault="qualified">
      <xs:element name="shop">
        <xs:complexType><xs:sequence>
          <xs:element name="item" maxOccurs="unbounded"><xs:complexType>
            <xs:attribute name="id" type="xs:string"/>
          </xs:complexType></xs:element>
          <xs:element name="order" minOccurs="0" maxOccurs="unbounded"><xs:complexType>
            <xs:attribute name="item" type="xs:string"/>
          </xs:complexType></xs:element>
        </xs:sequence></xs:complexType>
        <xs:key name="itemKey"><xs:selector xpath=".//s:item"/><xs:field xpath="@id"/></xs:key>
        <xs:keyref name="orderItem" refer="s:itemKey">
          <xs:selector xpath="s:order"/><xs:field xpath="@item"/>
        </xs:keyref>
      </xs:element>
    </xs:schema>`;
    const codes = (content: string) =>
      new Checkr()
        .validate(`<shop xmlns="urn:shop">${content}</shop>`, xsd)
        .errors.map((e) => e.code);

    it("accepts unique keys and a resolvable reference", () => {
      expect(codes('<item id="a"/><item id="b"/><order item="b"/>')).toEqual([]);
    });

    it("reports a duplicate key", () => {
      expect(codes('<item id="a"/><item id="a"/>')).toEqual(["UNIQUENESS_VIOLATION"]);
    });

    it("reports a dangling reference", () => {
      expect(codes('<item id="a"/><order item="x"/>')).toEqual(["REFERENCE_VIOLATION"]);
    });
  });

  describe("field rules", () => {
    const validate = (constraint: string, content: string) => {
      const [kind, ...fields] = constraint.split(" ");
      const attributes = '<xs:attribute name="a"/><xs:attribute name="b"/>';
      const fieldXml = fields.map((field) => `<xs:field xpath="${field}"/>`).join("");
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:complexType name="Complex">${attributes}</xs:complexType>
        <xs:complexType name="Mixed" mixed="true">
          <xs:sequence><xs:element name="x" minOccurs="0"/></xs:sequence>
        </xs:complexType>
        <xs:complexType name="Node">
          <xs:sequence>
            <xs:element name="text" type="xs:string" minOccurs="0"/>
            <xs:element name="simple" minOccurs="0"><xs:complexType><xs:simpleContent>
              <xs:extension base="xs:string">${attributes}</xs:extension>
            </xs:simpleContent></xs:complexType></xs:element>
            <xs:element name="restricted" minOccurs="0"><xs:complexType><xs:simpleContent>
              <xs:restriction base="Mixed">
                <xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType>
              </xs:restriction>
            </xs:simpleContent></xs:complexType></xs:element>
            <xs:element name="inline" minOccurs="0">
              <xs:complexType>${attributes}</xs:complexType>
            </xs:element>
            <xs:element name="named" type="Complex" minOccurs="0"/>
          </xs:sequence>
          ${attributes}
        </xs:complexType>
        <xs:element name="r">
          <xs:complexType><xs:sequence>
            <xs:element name="k" type="Node" minOccurs="0" maxOccurs="unbounded"/>
            <xs:element name="f" type="Node" minOccurs="0" maxOccurs="unbounded"/>
          </xs:sequence></xs:complexType>
          <xs:${kind} name="id"><xs:selector xpath="k"/>${fieldXml}</xs:${kind}>
          <xs:keyref name="ref" refer="id"><xs:selector xpath="f"/>${fieldXml}</xs:keyref>
        </xs:element>
      </xs:schema>`;
      return new Checkr().validate(`<r>${content}</r>`, xsd).errors.map((e) => e.code);
    };

    it.each([
      ["key @a @b", '<k a="1" b="2"/><f a="1" b="2"/>'],
      ["key @a @b", '<k a="1" b="2"/><f a="1"/>'],
      ["key @a", ""],
      ["unique @a @b", '<k a="1"/><k a="1"/>'],
      ["key @a", '<k a=""/>'],
      ["key text", "<k><text/></k>"],
      ["key simple", "<k><simple/></k>"],
      ["key restricted", "<k><restricted/></k>"],
    ])("%s accepts %s", (constraint, content) => {
      expect(validate(constraint, content)).toEqual([]);
    });

    it.each([
      ["key @a @b", '<k a="1"/>', "MISSING_REQUIRED_ELEMENT"],
      ["unique @a", '<k a=""/><k a=""/>', "UNIQUENESS_VIOLATION"],
      ["unique text", "<k><text/></k><k><text/></k>", "UNIQUENESS_VIOLATION"],
      ["key @a @b", '<k a="1" b="2"/><f a="2" b="1"/>', "REFERENCE_VIOLATION"],
      ["key @a", '<f a="1"/>', "REFERENCE_VIOLATION"],
      ["key inline", '<k><inline a="1"/></k>', "TYPE_MISMATCH"],
      ["key named", '<k><named a="1"/></k>', "TYPE_MISMATCH"],
    ])("%s rejects %s", (constraint, content, code) => {
      expect(validate(constraint, content)).toEqual([code]);
    });
  });

  describe("a field without a simple type", () => {
    const validate = (kind: string, k: string, content: string) => {
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="global"/>
        <xs:element name="head" type="xs:string"/>
        <xs:element name="member" substitutionGroup="head"/>
        <xs:element name="simple"><xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType></xs:element>
        <xs:element name="r">
          <xs:complexType><xs:sequence>
            <xs:element name="i" maxOccurs="unbounded">
              <xs:complexType><xs:sequence>${k}</xs:sequence></xs:complexType>
            </xs:element>
          </xs:sequence></xs:complexType>
          <xs:${kind} name="id"><xs:selector xpath="i"/><xs:field xpath="*"/></xs:${kind.split(" ")[0]}>
        </xs:element>
      </xs:schema>`;
      return new Checkr().validate(`<r>${content}</r>`, xsd).errors.map((e) => e.code);
    };
    const twice = (name: string) => `<i><${name}/></i>`.repeat(2);

    it.each([
      ["k", '<xs:element name="k"/>'],
      ["k", '<xs:element name="k" type="xs:anyType"/>'],
      ["global", '<xs:element ref="global"/>'],
      ["k", '<xs:element name="k"><xs:complexType mixed="true"/></xs:element>'],
    ])("is an error on <%s> declared as %s", (name, k) => {
      for (const content of [`<i><${name}/></i>`, `<i><${name}>1</${name}></i>`]) {
        expect(validate("key", k, content)).toEqual(["TYPE_MISMATCH"]);
        expect(validate("unique", k, content)).toEqual(["TYPE_MISMATCH"]);
        expect(validate('keyref refer="none"', k, content)).toEqual(["TYPE_MISMATCH"]);
      }
      expect(validate("unique", k, twice(name))).toEqual(["TYPE_MISMATCH", "TYPE_MISMATCH"]);
    });

    it("leaves an element with an xsi:type to its text", () => {
      const k = (text: string) =>
        `<i><k xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xs="http://www.w3.org/2001/XMLSchema" xsi:type="xs:string">${text}</k></i>`;
      expect(validate("key", '<xs:element name="k"/>', k("1") + k("2"))).toEqual([]);
      expect(validate("key", '<xs:element name="k"/>', k("1") + k("1"))).toEqual([
        "UNIQUENESS_VIOLATION",
      ]);
    });

    it.each([
      ["k", '<xs:element name="k" type="xs:string"/>'],
      [
        "k",
        '<xs:element name="k"><xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType></xs:element>',
      ],
      ["simple", '<xs:element ref="simple"/>'],
      ["member", '<xs:element ref="member"/>'],
    ])("is not what an empty <%s> is, declared as %s", (name, k) => {
      expect(validate("key", k, `<i><${name}/></i>`)).toEqual([]);
      expect(validate("unique", k, twice(name))).toEqual(["UNIQUENESS_VIOLATION"]);
    });
  });

  describe("below the root element", () => {
    const codes = (declarations: string, xml: string) =>
      new Checkr()
        .validate(
          xml,
          `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
            <xs:complexType name="Base">
              <xs:sequence><xs:element name="k" type="K" minOccurs="0" maxOccurs="unbounded"/></xs:sequence>
            </xs:complexType>
            <xs:complexType name="K"><xs:attribute name="a"/></xs:complexType>
            ${declarations}
          </xs:schema>`,
        )
        .errors.map((e) => e.code);

    const constraint = (kind: string, selector: string) =>
      `<xs:${kind}><xs:selector xpath="${selector}"/><xs:field xpath="@a"/></xs:${kind.split(" ")[0]}>`;
    const unique = constraint('unique name="u"', "k");
    const g = `<xs:element name="g" type="Base" minOccurs="0" maxOccurs="unbounded">${unique}</xs:element>`;
    const root = (content: string, constraints = "") =>
      `<xs:element name="r"><xs:complexType>${content}</xs:complexType>${constraints}</xs:element>`;
    const derived = (kind: string, base: string, content: string) =>
      `<xs:complexContent><xs:${kind} base="${base}"><xs:sequence>${content}</xs:sequence></xs:${kind}></xs:complexContent>`;

    it.each([
      ["a sequence", root(`<xs:sequence>${g}</xs:sequence>`)],
      ["a choice", root(`<xs:choice>${g}</xs:choice>`)],
      ["an extension", root(derived("extension", "Base", g))],
      ["a restriction", root(derived("restriction", "xs:anyType", g))],
      [
        "a named type",
        `<xs:complexType name="T"><xs:sequence>${g}</xs:sequence></xs:complexType><xs:element name="r" type="T"/>`,
      ],
      [
        "a reference to a global element",
        `<xs:element name="g" type="Base">${unique}</xs:element>${root('<xs:sequence><xs:element ref="g"/></xs:sequence>')}`,
      ],
      [
        "an element that extends a type",
        root(
          `<xs:sequence><xs:element name="g"><xs:complexType>${derived("extension", "Base", "")}</xs:complexType>${unique}</xs:element></xs:sequence>`,
        ),
      ],
      [
        "an element that restricts a type",
        root(
          `<xs:sequence><xs:element name="g"><xs:complexType>${derived("restriction", "Base", '<xs:element name="k" type="K" maxOccurs="2"/>')}</xs:complexType>${unique}</xs:element></xs:sequence>`,
        ),
      ],
    ])("applies xs:unique in %s", (_, declarations) => {
      expect(codes(declarations, '<r><g><k a="1"/><k a="2"/></g></r>')).toEqual([]);
      expect(codes(declarations, '<r><g><k a="1"/><k a="1"/></g></r>')).toEqual([
        "UNIQUENESS_VIOLATION",
      ]);
    });

    it("applies xs:unique two levels deep, for each element on its own", () => {
      const xsd = root(
        `<xs:sequence><xs:element name="h"><xs:complexType><xs:sequence>${g}</xs:sequence></xs:complexType></xs:element></xs:sequence>`,
      );
      expect(codes(xsd, '<r><h><g><k a="1"/></g><g><k a="1"/></g></h></r>')).toEqual([]);
      expect(codes(xsd, '<r><h><g><k a="1"/><k a="1"/></g></h></r>')).toEqual([
        "UNIQUENESS_VIOLATION",
      ]);
    });

    describe("xs:keyref", () => {
      const f = '<xs:element name="f" type="K" minOccurs="0" maxOccurs="unbounded"/>';
      const onRoot = root(
        `<xs:sequence>${g}${f}</xs:sequence>`,
        constraint('keyref name="ref" refer="u"', "f"),
      );

      it.each([
        ["a value of a child", '<g><k a="1"/></g><g><k a="2"/></g><f a="2"/>', []],
        ["a value no child has", '<g><k a="1"/></g><f a="2"/>', ["REFERENCE_VIOLATION"]],
        [
          "a value two children have",
          '<g><k a="1"/></g><g><k a="1"/></g><f a="1"/>',
          ["REFERENCE_VIOLATION"],
        ],
        [
          "a value three children have",
          '<g><k a="1"/></g><g><k a="1"/></g><g><k a="1"/></g><f a="1"/>',
          ["REFERENCE_VIOLATION"],
        ],
      ])("on the root, checks %s", (_, content, expected) => {
        expect(codes(onRoot, `<r>${content}</r>`)).toEqual(expected);
      });

      const h = `<xs:element name="h"><xs:complexType><xs:sequence>${f}</xs:sequence></xs:complexType>${constraint('keyref name="ref" refer="u"', "f")}</xs:element>`;

      it("does not find a key on a sibling", () => {
        const xsd = root(`<xs:sequence>${g}${h}</xs:sequence>`);
        expect(codes(xsd, '<r><g><k a="1"/></g><h><f a="1"/></h></r>')).toEqual([
          "REFERENCE_VIOLATION",
        ]);
      });

      it("does not find a key on an ancestor", () => {
        const k = '<xs:element name="k" type="K"/>';
        const xsd = root(`<xs:sequence>${k}${h}</xs:sequence>`, unique);
        expect(codes(xsd, '<r><k a="1"/><h><f a="1"/></h></r>')).toEqual(["REFERENCE_VIOLATION"]);
      });
    });
  });
});
