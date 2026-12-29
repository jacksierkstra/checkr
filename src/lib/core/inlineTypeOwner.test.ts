import { Checkr } from "@lib/core/main";

const XS = `xmlns:xs="http://www.w3.org/2001/XMLSchema"`;
const codes = (xml: string, declarations: string) =>
  new Checkr()
    .validate(xml, `<xs:schema ${XS}>${declarations}</xs:schema>`)
    .errors.map((error) => error.code);

const rangedAttribute = `
  <xs:attribute name="a"><xs:simpleType>
    <xs:restriction base="xs:int"><xs:minInclusive value="10"/></xs:restriction>
  </xs:simpleType></xs:attribute>`;

describe("inline types apply only to the node that declares them", () => {
  it("keeps an attribute's type off an element without children", () => {
    const xsd = `<xs:element name="r"><xs:complexType>${rangedAttribute}</xs:complexType></xs:element>`;
    expect(codes(`<r a="15"/>`, xsd)).toEqual([]);
    expect(codes(`<r a="5"/>`, xsd)).toEqual(["RANGE_VIOLATION"]);
  });

  it("keeps an attribute's type off an element with child elements", () => {
    const xsd = `<xs:element name="r"><xs:complexType>
      <xs:sequence><xs:element name="c" type="xs:string"/></xs:sequence>${rangedAttribute}
    </xs:complexType></xs:element>`;
    expect(codes(`<r a="15"><c>text</c></r>`, xsd)).toEqual([]);
    expect(codes(`<r a="5"><c>text</c></r>`, xsd)).toEqual(["RANGE_VIOLATION"]);
  });

  it.each([
    ["list", `<xs:list itemType="xs:int"/>`],
    ["union", `<xs:union memberTypes="xs:int xs:boolean"/>`],
  ])("keeps an attribute's inline %s type off its element", (_kind, type) => {
    const xsd = `<xs:element name="r"><xs:complexType mixed="true">
      <xs:attribute name="a"><xs:simpleType>${type}</xs:simpleType></xs:attribute>
    </xs:complexType></xs:element>`;
    expect(codes(`<r a="1">text</r>`, xsd)).toEqual([]);
  });

  it("keeps an attribute's facets off simple content", () => {
    const xsd = `<xs:complexType name="N"><xs:simpleContent>
      <xs:extension base="xs:string"><xs:attribute name="a" type="xs:string"/></xs:extension>
    </xs:simpleContent></xs:complexType>
    <xs:element name="r"><xs:complexType><xs:simpleContent>
      <xs:restriction base="N"><xs:maxLength value="3"/>
        <xs:attribute name="a"><xs:simpleType>
          <xs:restriction base="xs:string"><xs:minLength value="4"/></xs:restriction>
        </xs:simpleType></xs:attribute>
      </xs:restriction>
    </xs:simpleContent></xs:complexType></xs:element>`;
    expect(codes(`<r a="long">12</r>`, xsd)).toEqual([]);
    expect(codes(`<r a="long">1234</r>`, xsd)).toContain("RANGE_VIOLATION");
  });

  it("keeps a child element's simple content off its parent", () => {
    const xsd = `<xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="c"><xs:complexType><xs:simpleContent>
        <xs:extension base="xs:int"/>
      </xs:simpleContent></xs:complexType></xs:element>
      <xs:element name="d" type="xs:string"/>
    </xs:sequence></xs:complexType></xs:element>`;
    expect(codes(`<r><c>1</c><d>text</d></r>`, xsd)).toEqual([]);
  });

  it.each([
    ["restriction", `<xs:restriction base="xs:int"/>`, "1"],
    ["list", `<xs:list itemType="xs:int"/>`, "1 2"],
    ["union", `<xs:union memberTypes="xs:int xs:boolean"/>`, "true"],
  ])("still applies an element's own inline %s type", (_kind, type, valid) => {
    const xsd = `<xs:element name="r"><xs:simpleType>${type}</xs:simpleType></xs:element>`;
    expect(codes(`<r>${valid}</r>`, xsd)).toEqual([]);
    expect(codes(`<r>text</r>`, xsd)).toEqual(["TYPE_MISMATCH"]);
  });
});
