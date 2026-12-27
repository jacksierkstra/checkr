import { Checkr } from "@lib/core/main";

const XSD = "http://www.w3.org/2001/XMLSchema";
const XSI = `xmlns:xsi="${XSD}-instance"`;

const codes = (xml: string, declarations: string, attributes = "") =>
  new Checkr()
    .validate(xml, `<xs:schema xmlns:xs="${XSD}" ${attributes}>${declarations}</xs:schema>`)
    .errors.map((error) => error.code);

describe.each(["xs", "xsd", "foo"])("xsi:type under the prefix %s", (prefix) => {
  const xmlns = `${XSI} xmlns:${prefix}="${XSD}"`;
  const v = (type: string, value: string) => `<v xsi:type="${prefix}:${type}">${value}</v>`;
  const root = (content: string) => `<r ${xmlns}>${content}</r>`;
  const declared = (type: string, constraint = "") => `
    <xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="v" type="${type}" maxOccurs="unbounded"/>
    </xs:sequence></xs:complexType>${constraint}</xs:element>`;
  const constraint = (kind: string) =>
    `<xs:${kind} name="k"><xs:selector xpath="v"/><xs:field xpath="."/></xs:${kind}>`;

  it.each([
    ["xs:anySimpleType", "int", "abc", ["TYPE_MISMATCH"]],
    ["xs:anySimpleType", "int", "1", []],
    ["xs:anySimpleType", "string", "abc", []],
    ["xs:anyType", "int", "abc", ["TYPE_MISMATCH"]],
    ["xs:anyType", "anyType", "abc", []],
    ["xs:anyType", "IDREF", "abc", ["UNRESOLVED_IDREF"]],
    ["xs:decimal", "string", "1", ["TYPE_MISMATCH"]],
    ["xs:decimal", "byte", "1", []],
    ["xs:decimal", "byte", "300", ["TYPE_MISMATCH"]],
    ["xs:decimal", "decimal", "1.5", []],
    ["xs:anySimpleType", "nonsense", "1", ["TYPE_MISMATCH"]],
  ])("reads for %s the type %s with the value %s", (type, xsiType, value, expected) => {
    expect(codes(root(v(xsiType, value)), declared(type))).toEqual(expected);
  });

  it("finds the xs:ID that only the xsi:type gives", () => {
    expect(codes(root(v("ID", "a") + v("ID", "a")), declared("xs:anySimpleType"))).toEqual([
      "DUPLICATE_ID",
    ]);
    expect(codes(root(v("ID", "a") + v("IDREF", "a")), declared("xs:anySimpleType"))).toEqual([]);
  });

  it("compares the fields of xs:unique by the type in xsi:type", () => {
    const xsd = declared("xs:anySimpleType", constraint("unique"));
    const pair = (type: string) => root(v(type, "3.0") + v(type, "3"));
    expect(codes(pair("decimal"), xsd)).toEqual(["UNIQUENESS_VIOLATION"]);
    expect(codes(pair("string"), xsd)).toEqual([]);
  });

  it("compares a field that has a simple type only by its xsi:type, also when it is empty", () => {
    const xsd = declared("xs:anyType", constraint("key"));
    expect(codes(root(v("string", "")), xsd)).toEqual([]);
    expect(codes(root(v("string", "") + v("string", "")), xsd)).toEqual(["UNIQUENESS_VIOLATION"]);
    expect(codes(root(v("anyType", "1")), xsd)).toEqual(["TYPE_MISMATCH"]);
  });

  it.each([
    ["simple", '<xs:simpleType><xs:restriction base="xs:int"/></xs:simpleType>'],
    ["complex", "<xs:complexType><xs:sequence/></xs:complexType>"],
  ])("rejects it for an anonymous %s type, from which nothing derives", (_, type) => {
    const xsd = `<xs:element name="v">${type}</xs:element>
      <xs:element name="r"><xs:complexType><xs:sequence><xs:element name="v">${type}</xs:element></xs:sequence></xs:complexType></xs:element>`;
    expect(codes(root(v("int", "1")), xsd)).toEqual(["TYPE_MISMATCH"]);
    expect(codes(v("int", "1").replace("<v", `<v ${xmlns}`), xsd)).toEqual(["TYPE_MISMATCH"]);
  });

  it("accepts a member type of a union, unless it is blocked or the union has facets", () => {
    const union = `<xs:simpleType name="U"><xs:union memberTypes="xs:int xs:boolean"/></xs:simpleType>`;
    const inline = `<xs:element name="v"><xs:simpleType><xs:union memberTypes="xs:int"/></xs:simpleType></xs:element>`;
    const xml = v("int", "1").replace("<v", `<v ${xmlns}`);
    expect(codes(xml, `${union}<xs:element name="v" type="U"/>`)).toEqual([]);
    expect(codes(xml, inline)).toEqual([]);
    expect(codes(xml, `${union}<xs:element name="v" type="U" block="restriction"/>`)).toEqual([
      "DERIVATION_BLOCKED",
    ]);
    const restricted = `${union}<xs:simpleType name="R"><xs:restriction base="U"><xs:enumeration value="1"/></xs:restriction></xs:simpleType>`;
    expect(codes(xml, `${restricted}<xs:element name="v" type="R"/>`)).toEqual(["TYPE_MISMATCH"]);
  });
});

describe("the prefix in xsi:type", () => {
  const declaration = '<xs:element name="v" type="xs:anySimpleType"/>';

  it("may be left out when the XSD namespace is the default one", () => {
    const xml = (value: string) =>
      `<t:v xmlns:t="urn:t" xmlns="${XSD}" ${XSI} xsi:type=" int ">${value}</t:v>`;
    expect(codes(xml("abc"), declaration, 'targetNamespace="urn:t"')).toEqual(["TYPE_MISMATCH"]);
    expect(codes(xml("1"), declaration, 'targetNamespace="urn:t"')).toEqual([]);
  });

  it("does not stand for the XSD namespace when the document does not say so", () => {
    expect(codes(`<v ${XSI} xsi:type="xs:int">1</v>`, declaration)).toEqual(["TYPE_MISMATCH"]);
    const other = `<v ${XSI} xmlns:xs="urn:t" xsi:type="xs:int">1</v>`;
    expect(codes(other, declaration)).toEqual(["TYPE_MISMATCH"]);
  });

  it("tells a built-in type from one of the schema with the same name", () => {
    const xsd = `${declaration}<xs:simpleType name="int"><xs:restriction base="xs:string"/></xs:simpleType>`;
    expect(codes(`<v ${XSI} xmlns:xs="${XSD}" xsi:type="xs:int">a</v>`, xsd)).toEqual([
      "TYPE_MISMATCH",
    ]);
    expect(codes(`<v ${XSI} xsi:type="int">a</v>`, xsd)).toEqual([]);
  });
});

describe("a complex type in xsi:type", () => {
  const xsd = `
    <xs:complexType name="B"><xs:sequence/></xs:complexType>
    <xs:complexType name="T"><xs:complexContent><xs:extension base="B">
      <xs:sequence><xs:element name="k" type="xs:decimal" minOccurs="0" maxOccurs="unbounded"/></xs:sequence>
      <xs:attribute name="id" type="xs:ID"/>
    </xs:extension></xs:complexContent></xs:complexType>
    <xs:element name="r"><xs:complexType><xs:sequence>
      <xs:element name="v" type="B" maxOccurs="unbounded">
        <xs:unique name="u"><xs:selector xpath="k"/><xs:field xpath="."/></xs:unique>
      </xs:element>
    </xs:sequence></xs:complexType></xs:element>`;
  const root = (content: string) => `<r ${XSI}>${content}</r>`;

  it("gives the xs:ID attributes that it adds", () => {
    const v = '<v xsi:type="T" id="a"/>';
    expect(codes(root(v), xsd)).toEqual([]);
    expect(codes(root(v + v), xsd)).toEqual(["DUPLICATE_ID"]);
  });

  it("keeps the identity constraints of the element, also on the children that it adds", () => {
    expect(codes(root('<v xsi:type="T"><k>1</k><k>2</k></v>'), xsd)).toEqual([]);
    expect(codes(root('<v xsi:type="T"><k>1</k><k>1.0</k></v>'), xsd)).toEqual([
      "UNIQUENESS_VIOLATION",
    ]);
  });
});
