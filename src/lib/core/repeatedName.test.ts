import { Checkr } from "@lib/core/main";

const OCCURRENCE = "OCCURRENCE_VIOLATION";
const ORDER = "SEQUENCE_VIOLATION";
const MISSING = "MISSING_REQUIRED_ELEMENT";

const el = (name: string, attributes = ""): string => `<xs:element name="${name}" ${attributes}/>`;
const F = el("f");
const M = el("m");
const OPTIONAL_F = `<xs:sequence minOccurs="0">${el("f", 'maxOccurs="2"')}</xs:sequence>`;

const validate = (children: string, content: string): (string | undefined)[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
    <xs:element name="r" nillable="true"><xs:complexType><xs:sequence>${content}</xs:sequence>
    </xs:complexType></xs:element></xs:schema>`;
  const xml = `<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ${children}</r>`;
  return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
};

/** `children` lists the names of the child elements of the root. */
const codes = (children: string, content: string): (string | undefined)[] =>
  validate(`>${children.replace(/\w+/g, "<$&/>")}`, content);

describe("a name that a type declares more than once", () => {
  it.each([
    ["f m f", []],
    ["f m", [ORDER, OCCURRENCE]],
    ["f f m", [ORDER]],
    ["m f f", [ORDER]],
    ["f m f f", [ORDER, OCCURRENCE]],
    ["f f", [MISSING, ORDER]],
    ["", [MISSING, MISSING, MISSING]],
  ])("f, m, f: '%s' gives %j", (children, expected) => {
    expect(codes(children, F + M + F)).toEqual(expected);
  });

  it.each([
    ["", [MISSING]],
    ["f", []],
    ["f f", []],
    ["f f f", []],
    ["f f f f", [OCCURRENCE]],
  ])("f, then an optional sequence of f: '%s' gives %j", (children, expected) => {
    expect(codes(children, F + OPTIONAL_F)).toEqual(expected);
  });

  it("follows the position, not only the total", () => {
    const content = el("f", 'minOccurs="2" maxOccurs="3"') + M + el("f", 'maxOccurs="3"');
    expect(codes("f f m f", content)).toEqual([]);
    expect(codes("f m f f", content)).toEqual([ORDER]);
  });

  it("can stand in a neighbouring group, before or after another element", () => {
    expect(codes("f m f", F + M + OPTIONAL_F)).toEqual([]);
    const choice = `<xs:choice>${F}${M}</xs:choice>`;
    expect(codes("f f", F + choice)).toEqual([]);
    expect(codes("f m", F + choice)).toEqual([]);
    expect(codes("f f f", F + choice)).toEqual([OCCURRENCE]);
    expect(codes("f f m m", F + choice)).toEqual(["CHOICE_VIOLATION"]);
  });

  it("counts a name over two groups", () => {
    const twice = `<xs:sequence minOccurs="2" maxOccurs="2">${F}</xs:sequence>`;
    expect(codes("f f f f", twice + twice)).toEqual([]);
    expect(codes("f f f f f", twice + twice)).toEqual([OCCURRENCE]);
    const many = `<xs:sequence minOccurs="0" maxOccurs="unbounded">${F}</xs:sequence>`;
    expect(codes("f f f f f", F + many)).toEqual([]);
    const never = `<xs:sequence minOccurs="0" maxOccurs="0">${el("f", 'maxOccurs="unbounded"')}</xs:sequence>`;
    expect(codes("f", F + never)).toEqual([]);
    expect(codes("f f", F + never)).toEqual([OCCURRENCE]);
  });

  it("reports an invalid value once", () => {
    const f = el("f", 'type="xs:int"');
    const values = "><f>x</f><m/><f>1</f>";
    expect(validate(values, f + M + f)).toEqual(["TYPE_MISMATCH"]);
    const repeated = `<xs:sequence maxOccurs="2">${f}${M}${f}</xs:sequence>`;
    expect(validate(values, repeated)).toEqual(["TYPE_MISMATCH"]);
  });

  it("checks the fixed value of the declaration at the position of the child", () => {
    const content = el("f", 'fixed="a" maxOccurs="2"') + M + el("f", 'fixed="b"');
    expect(validate("><f>a</f><f>a</f><m/><f>b</f>", content)).toEqual([]);
    expect(validate("><f>a</f><m/><f>a</f>", content)).toHaveLength(1);
    expect(validate("><f>a</f><f>b</f>", el("f", 'fixed="a"') + OPTIONAL_F)).toEqual([]);
  });

  it("counts an xs:ID once", () => {
    const f = el("f", 'type="xs:ID"');
    expect(validate("><f>a</f><m/><f>b</f>", f + M + f)).toEqual([]);
    expect(validate("><f>a</f><m/><f>a</f>", f + M + f)).toEqual(["DUPLICATE_ID"]);
  });

  it("keeps names that differ only in case apart", () => {
    const content = el("a", 'type="xs:ID"') + el("A", 'type="xs:ID"');
    expect(validate("><a>x</a><A>y</A>", content)).not.toContain("DUPLICATE_ID");
  });

  it("accepts an empty nil element", () => {
    expect(validate('xsi:nil="true">', F + M + F)).toEqual([]);
  });

  it("applies to what an extension adds to its base", () => {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:complexType name="Base"><xs:sequence>${F}${M}</xs:sequence></xs:complexType>
      <xs:element name="r"><xs:complexType><xs:complexContent><xs:extension base="Base">
      <xs:sequence>${F}</xs:sequence></xs:extension></xs:complexContent></xs:complexType>
      </xs:element></xs:schema>`;
    expect(new Checkr().validate("<r><f/><m/><f/></r>", xsd).errors).toEqual([]);
    expect(new Checkr().validate("<r><f/><m/></r>", xsd).valid).toBe(false);
  });
});
