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
});
