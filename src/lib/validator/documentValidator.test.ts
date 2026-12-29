import { Checkr } from "@lib/core/main";

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
const codes = (xml: string, declarations: string, attributes = "") =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${declarations}</xs:schema>`,
    )
    .errors.map((error) => error.code);
const nested = (name: string, depth: number, inner = "") =>
  `<${name}>`.repeat(depth) + inner + `</${name}>`.repeat(depth);

describe("a schema that contains itself", () => {
  const content = '<xs:sequence><xs:element ref="n" minOccurs="0"/></xs:sequence>';

  it.each([
    [
      "an element",
      `<xs:element name="n"><xs:complexType>${content}<xs:attribute name="a" type="xs:int"/></xs:complexType></xs:element>`,
    ],
    [
      "a named type",
      `<xs:element name="n" type="N"/><xs:complexType name="N">${content}<xs:attribute name="a" type="xs:int"/></xs:complexType>`,
    ],
    [
      "a group",
      `<xs:group name="G">${content}</xs:group><xs:element name="n"><xs:complexType><xs:group ref="G"/><xs:attribute name="a" type="xs:int"/></xs:complexType></xs:element>`,
    ],
  ])("is checked at any depth: %s", (_, xsd) => {
    expect(codes(nested("n", 60, '<n a="1"/>'), xsd)).toEqual([]);
    expect(codes(nested("n", 60, '<n a="x"/>'), xsd)).toEqual(["ATTRIBUTE_INVALID"]);
    expect(codes(nested("n", 60, "<q/>"), xsd)).toEqual(["UNEXPECTED_ELEMENT"]);
  });
});

describe("the root element", () => {
  it("must be declared, unless it has an xsi:type", () => {
    const type = '<xs:complexType name="T"/>';
    expect(codes("<q/>", type)).toEqual(["UNEXPECTED_ELEMENT"]);
    expect(codes(`<q ${XSI} xsi:type="T"/>`, type)).toEqual([]);
  });

  it("must not be abstract", () => {
    expect(codes("<r/>", '<xs:element name="r" abstract="true"/>')).toEqual(["ABSTRACT_ELEMENT"]);
  });
});

describe("the content that a type allows", () => {
  const type = (body: string) =>
    `<xs:element name="r"><xs:complexType>${body}</xs:complexType></xs:element><xs:element name="k"/>`;

  it.each([
    ["nothing", type(""), "<r/>", []],
    ["nothing", type(""), "<r><k/></r>", ["UNEXPECTED_ELEMENT"]],
    ["nothing", type(""), "<r> </r>", ["TYPE_MISMATCH"]],
    [
      "a simple value",
      '<xs:element name="r" type="xs:string"/>',
      "<r><k/></r>",
      ["UNEXPECTED_ELEMENT"],
    ],
    ["everything", '<xs:element name="r"/>', "<r>x<k/><q/></r>", []],
  ])("%s, declared as %s: %s gives %j", (_, xsd, xml, expected) => {
    expect(codes(xml, xsd)).toEqual(expected);
  });
});

describe("the block of an element or a type", () => {
  const types = (block: string) => `
    <xs:complexType name="B" ${block}><xs:sequence/></xs:complexType>
    <xs:complexType name="E"><xs:complexContent><xs:extension base="B">
      <xs:attribute name="a"/></xs:extension></xs:complexContent></xs:complexType>`;
  const head = (elementBlock: string, typeBlock: string) => `${types(typeBlock)}
    <xs:element name="head" type="B" ${elementBlock}/>
    <xs:element name="member" type="E" substitutionGroup="head"/>
    <xs:element name="r"><xs:complexType><xs:sequence><xs:element ref="head"/></xs:sequence></xs:complexType></xs:element>`;

  it.each([
    ["", "", true],
    ['block="restriction"', "", true],
    ['block="extension"', "", false],
    ["", 'block="extension"', false],
    ['block="#all"', "", false],
  ])("on the element '%s' and on its type '%s'", (elementBlock, typeBlock, isAllowed) => {
    const xsd = head(elementBlock, typeBlock);
    expect(codes(`<r><head ${XSI} xsi:type="E" a="1"/></r>`, xsd)).toEqual(
      isAllowed ? [] : ["DERIVATION_BLOCKED"],
    );
    expect(codes('<r><member a="1"/></r>', xsd).length === 0).toBe(isAllowed);
  });

  it("keeps the members of a member away, when that one blocks substitution", () => {
    const xsd = `<xs:element name="d"/>
      <xs:element name="c" substitutionGroup="d" block="substitution"/><xs:element name="b" substitutionGroup="c"/>
      <xs:element name="r"><xs:complexType><xs:sequence><xs:element ref="d"/></xs:sequence></xs:complexType></xs:element>`;
    expect(codes("<r><c/></r>", xsd)).toEqual([]);
    expect(codes("<r><b/></r>", xsd)).toEqual(["DERIVATION_BLOCKED"]);
  });

  it("can keep substitutes away and still allow a derived type", () => {
    const xsd = head('block="substitution"', "");
    expect(codes(`<r><head ${XSI} xsi:type="E" a="1"/></r>`, xsd)).toEqual([]);
    expect(codes("<r><member/></r>", xsd)).not.toEqual([]);
  });
});

describe("the blockDefault of a schema", () => {
  const xsd = (type: string, block: string, typeBlock = "") => `
    <xs:simpleType name="S"><xs:restriction base="xs:string"/></xs:simpleType>
    <xs:simpleType name="SR"><xs:restriction base="S"/></xs:simpleType>
    <xs:complexType name="C" ${typeBlock}><xs:sequence/></xs:complexType>
    <xs:complexType name="CE"><xs:complexContent><xs:extension base="C"/></xs:complexContent></xs:complexType>
    <xs:element name="head" type="${type.slice(0, 1)}" ${block}/>
    <xs:element name="member" type="${type}" substitutionGroup="head"/>
    <xs:element name="r"><xs:complexType><xs:sequence><xs:element ref="head"/></xs:sequence></xs:complexType></xs:element>`;
  const EMPTY = 'block=""';
  /** The errors for the member, then those for the type of the member in an xsi:type. */
  const both = (value: string, type: string, block: string, typeBlock = "") =>
    ["<member/>", `<head ${XSI} xsi:type="${type}"/>`].map((child) =>
      codes(`<r>${child}</r>`, xsd(type, block, typeBlock), `blockDefault="${value}"`),
    );

  it.each(["", "restriction", "substitution", "#all"])(
    "'%s' gives way to an empty block",
    (value) => {
      expect(both(value, "SR", EMPTY)).toEqual([[], []]);
      expect(both(value, "C", EMPTY)).toEqual([[], []]);
    },
  );

  it.each([
    ["restriction", "SR", ""],
    ["#all", "SR", ""],
    ["extension", "CE", EMPTY],
    ["#all", "CE", EMPTY],
  ])("'%s' blocks the type %s, with '%s' on the head", (value, type, block) => {
    expect(both(value, type, block)).toEqual([["DERIVATION_BLOCKED"], ["DERIVATION_BLOCKED"]]);
  });

  it("gives way to an empty block on the element and on its type", () => {
    expect(both("extension", "CE", EMPTY, EMPTY)).toEqual([[], []]);
  });
});
