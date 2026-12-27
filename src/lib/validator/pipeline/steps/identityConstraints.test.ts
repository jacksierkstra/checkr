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
      ["key inline", '<k><inline a="1"/></k>', "MISSING_REQUIRED_ELEMENT"],
      ["key named", '<k><named a="1"/></k>', "MISSING_REQUIRED_ELEMENT"],
    ])("%s rejects %s", (constraint, content, code) => {
      expect(validate(constraint, content)).toEqual([code]);
    });
  });
});
