import { Checkr } from "@lib/core/main";

const schema = (declarations: string) =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declarations}</xs:schema>`;
const codesOf = (xml: string, declarations: string) =>
  new Checkr().validate(xml, schema(declarations)).errors.map((error) => error.code);

describe("identity constraints", () => {
  it("sees the keys of nested elements with the same constraint, its own values first", () => {
    const item = '<xs:complexType><xs:attribute name="a"/></xs:complexType>';
    const g = `<xs:element name="g">
      <xs:complexType><xs:choice minOccurs="0" maxOccurs="unbounded">
        <xs:element name="k">${item}</xs:element><xs:element name="f">${item}</xs:element><xs:element ref="g"/>
      </xs:choice></xs:complexType>
      <xs:key name="key"><xs:selector xpath="k"/><xs:field xpath="@a"/></xs:key>
      <xs:keyref name="ref" refer="key"><xs:selector xpath="f"/><xs:field xpath="@a"/></xs:keyref>
    </xs:element>`;
    const codes = (content: string) => codesOf(`<g>${content}</g>`, g);
    const twoChildren = '<g><k a="1"/></g><g><k a="1"/></g><f a="1"/>';

    expect(codes('<g><k a="1"/></g><f a="1"/>')).toEqual([]);
    expect(codes(twoChildren)).toEqual(["REFERENCE_VIOLATION"]);
    expect(codes(`<k a="1"/>${twoChildren}`)).toEqual([]);
  });

  describe("the value of a field", () => {
    const root = (field: string, k: string, more = "") =>
      `<xs:element name="r"><xs:complexType><xs:sequence>
        <xs:element name="k" maxOccurs="unbounded">${k}</xs:element>
      </xs:sequence></xs:complexType>
      <xs:unique name="u"><xs:selector xpath="k"/><xs:field xpath="${field}"/></xs:unique></xs:element>${more}`;
    const attribute = (more: string) =>
      `<xs:complexType><xs:attribute name="a" ${more}/></xs:complexType>`;

    it.each(["default", "fixed"])("is the %s of an attribute that is absent", (kind) => {
      const xsd = root("@a", attribute(`type="xs:int" ${kind}="1"`));
      expect(codesOf('<r><k/><k a="1"/></r>', xsd)).toEqual(["UNIQUENESS_VIOLATION"]);
      expect(codesOf("<r><k/></r>", xsd)).toEqual([]);
    });

    it.each([
      ["the default of the global attribute", 'default="1"', "", "1"],
      ["its own default instead of that of the global one", 'default="1"', 'default="2"', "2"],
      [
        "its own fixed value instead of the default of the global one",
        'default="1"',
        'fixed="2"',
        "2",
      ],
    ])("is for an absent attribute with a ref %s", (_, global, own, value) => {
      const use = `<xs:complexType><xs:attribute ref="a" ${own}/></xs:complexType>`;
      const xsd = root("@a", use, `<xs:attribute name="a" type="xs:int" ${global}/>`);
      expect(codesOf(`<r><k/><k a="${value}"/></r>`, xsd)).toEqual(["UNIQUENESS_VIOLATION"]);
    });

    it("is an error when the field selects more than one node", () => {
      const xsd = root(
        "v",
        '<xs:complexType><xs:sequence><xs:element name="v" type="xs:int" maxOccurs="2"/></xs:sequence></xs:complexType>',
      );
      expect(codesOf("<r><k><v>1</v></k></r>", xsd)).toEqual([]);
      expect(codesOf("<r><k><v>1</v><v>2</v></k></r>", xsd)).toHaveLength(1);
    });

    it("compares names by their namespace, not by their prefix", () => {
      const xsd = root("@a", attribute('type="xs:QName"'));
      const pair = (second: string) =>
        `<r><k xmlns:p="urn:p" a="p:x"/><k xmlns:q="${second}" a="q:x"/></r>`;
      expect(codesOf(pair("urn:p"), xsd)).toEqual(["UNIQUENESS_VIOLATION"]);
      expect(codesOf(pair("urn:q"), xsd)).toEqual([]);
    });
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

  describe("values by type", () => {
    const simple = (name: string, base: string) =>
      `<xs:simpleType name="${name}"><xs:restriction base="${base}"/></xs:simpleType>`;
    const content = (kind: string, base: string) =>
      `<xs:complexType><xs:simpleContent><xs:${kind} base="${base}"/></xs:simpleContent></xs:complexType>`;
    const typed = (tag: string, name: string, type: string) =>
      type.startsWith("<")
        ? `<xs:${tag} name="${name}">${type}</xs:${tag}>`
        : `<xs:${tag} name="${name}" type="${type}"/>`;

    /** Both constraints on a key `k` and a reference `f`, each with its own type. */
    const validate = (tag: string, keyType: string, refType: string, xml: string) => {
      const declare = (name: string, type: string) => {
        const field = typed(tag, "v", type);
        const body = tag === "element" ? `<xs:sequence>${field}</xs:sequence>` : field;
        return `<xs:element name="${name}" minOccurs="0" maxOccurs="unbounded"><xs:complexType>${body}</xs:complexType></xs:element>`;
      };
      const field = `<xs:field xpath="${tag === "element" ? "v" : "@v"}"/>`;
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        ${simple("Dec", "xs:decimal")}${simple("Dec2", "Dec")}
        ${content("extension", "Dec2").replace("<xs:complexType", '$& name="Content"')}
        <xs:simpleType name="List"><xs:list itemType="xs:decimal"/></xs:simpleType>
        <xs:element name="r">
          <xs:complexType><xs:sequence>${declare("k", keyType)}${declare("f", refType)}</xs:sequence></xs:complexType>
          <xs:key name="id"><xs:selector xpath="k"/>${field}</xs:key>
          <xs:keyref name="ref" refer="id"><xs:selector xpath="f"/>${field}</xs:keyref>
        </xs:element>
      </xs:schema>`;
      return new Checkr().validate(`<r>${xml}</r>`, xsd).errors.map((e) => e.code);
    };
    const row = (tag: string, name: string, value: string) =>
      tag === "element" ? `<${name}><v>${value}</v></${name}>` : `<${name} v="${value}"/>`;

    const big = "12345678901234567890";
    const inline = '<xs:simpleType><xs:restriction base="Dec2"/></xs:simpleType>';
    describe.each(["element", "attribute"])("on an %s", (tag) => {
      it.each([
        ["xs:decimal", "1", "1.0"],
        ["xs:decimal", "-0", "+0.0"],
        ["xs:decimal", ".50", "00.5"],
        ["Dec", "1", "1.0"],
        ["Dec2", "1", "1.0"],
        [inline, "1", "1.0"],
        ["xs:integer", big, `+0${big}`],
        ["xs:double", "100", "1E2"],
        ["xs:double", "INF", "INF"],
        ["xs:float", "0.1", "0.10000000001"],
        ["xs:boolean", "true", "1"],
        ["xs:hexBinary", "ab", "AB"],
        ["xs:token", "a  b", " a b "],
        ["List", "1 2", " 1 2"],
      ])("%s has %s and %s as one value", (type, a, b) => {
        expect(validate(tag, type, type, row(tag, "k", a) + row(tag, "k", b))).toEqual([
          "UNIQUENESS_VIOLATION",
        ]);
        expect(validate(tag, type, type, row(tag, "k", a) + row(tag, "f", b))).toEqual([]);
      });

      it.each([
        ["xs:string", "1", "1.0"],
        ["xs:string", "a", " a"],
        ["xs:decimal", "1", "-1"],
        ["xs:decimal", "10", "1"],
        ["xs:decimal", "0.1", "0.10000000000000000001"],
        ["xs:integer", big, "12345678901234567891"],
        ["xs:double", "INF", "-INF"],
        ["xs:boolean", "true", "0"],
      ])("%s has %s and %s as two values", (type, a, b) => {
        expect(validate(tag, type, type, row(tag, "k", a) + row(tag, "k", b))).toEqual([]);
        expect(validate(tag, type, type, row(tag, "k", a) + row(tag, "f", b))).toEqual([
          "REFERENCE_VIOLATION",
        ]);
      });

      it("compares types with one primitive type by value, others never", () => {
        const refer = (keyType: string, refType: string) =>
          validate(tag, keyType, refType, row(tag, "k", "1") + row(tag, "f", "1"));
        expect(refer("xs:int", "Dec2")).toEqual([]);
        expect(refer("xs:token", "xs:string")).toEqual([]);
        expect(refer("xs:decimal", "xs:string")).toEqual(["REFERENCE_VIOLATION"]);
        expect(refer("xs:float", "xs:double")).toEqual(["REFERENCE_VIOLATION"]);
      });
    });

    it.each([
      ["a named type", "Content"],
      ["an extension of xs:decimal", content("extension", "xs:decimal")],
      ["an extension of a simple type", content("extension", "Dec2")],
      ["an extension of a complex type", content("extension", "Content")],
      ["a restriction of a complex type", content("restriction", "Content")],
    ])("finds the type of xs:simpleContent in %s", (_, type) => {
      const xml = row("element", "k", "1") + row("element", "f", "1.0");
      expect(validate("element", "xs:decimal", type, xml)).toEqual([]);
      expect(validate("element", type, "xs:decimal", xml)).toEqual([]);
    });

    it("compares the default of an empty element by value", () => {
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="r">
        <xs:complexType><xs:sequence>
          <xs:element name="k" type="xs:decimal" default="1.0" maxOccurs="unbounded"/>
        </xs:sequence></xs:complexType>
        <xs:unique name="id"><xs:selector xpath="k"/><xs:field xpath="."/></xs:unique>
      </xs:element></xs:schema>`;
      const { errors } = new Checkr().validate("<r><k/><k>1</k></r>", xsd);
      expect(errors.map((e) => e.code)).toEqual(["UNIQUENESS_VIOLATION"]);
    });

    it("rejects a field that only a wildcard accepts, unless its schema may not be loaded", () => {
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:o="urn:o">
        <xs:import namespace="urn:o"/>
        <xs:element name="r">
          <xs:complexType><xs:sequence>
            <xs:element name="k" maxOccurs="unbounded"><xs:complexType>
              <xs:anyAttribute processContents="skip"/>
            </xs:complexType></xs:element>
          </xs:sequence></xs:complexType>
          <xs:unique name="id"><xs:selector xpath="k"/><xs:field xpath="@v | @o:v"/></xs:unique>
        </xs:element></xs:schema>`;
      const codes = (content: string) =>
        new Checkr().validate(`<r xmlns:o="urn:o">${content}</r>`, xsd).errors.map((e) => e.code);
      expect(codes('<k v="1"/>')).toEqual(["TYPE_MISMATCH"]);
      expect(codes('<k o:v="1"/><k o:v="1.0"/>')).toEqual([]);
      expect(codes('<k o:v="1"/><k o:v="1"/>')).toEqual(["UNIQUENESS_VIOLATION"]);
    });
  });

  describe("a field without a simple type", () => {
    const validate = (kind: string, k: string, content: string) => {
      const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="global"/>
        <xs:element name="head" type="xs:string"/>
        <xs:element name="member" substitutionGroup="head"/>
        <xs:element name="simple"><xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType></xs:element>
        <xs:element name="other"><xs:key name="elsewhere"><xs:selector xpath="i"/><xs:field xpath="*"/></xs:key></xs:element>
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
        expect(validate('keyref refer="elsewhere"', k, content)).toEqual(["TYPE_MISMATCH"]);
      }
      expect(validate("unique", k, twice(name))).toEqual(["TYPE_MISMATCH", "TYPE_MISMATCH"]);
    });

    it("is not what an element with a simple xsi:type is", () => {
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
