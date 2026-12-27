import { Checkr } from "@lib/core/main";

const codes = (declaration: string, xml: string) =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declaration}</xs:schema>`,
    )
    .errors.map((error) => error.code);

describe("the value of an empty element", () => {
  const integer = (extra: string) => `<xs:element name="v" type="xs:integer" ${extra}/>`;

  it.each([
    ["default", 'default="5"', "<v/>", []],
    ["fixed", 'fixed="5"', "<v/>", []],
    ["a default, next to a comment", 'default="5"', "<v><!-- none --></v>", []],
    ["neither", "", "<v/>", ["TYPE_MISMATCH"]],
    ["a default, but not empty", 'default="5"', "<v> </v>", ["TYPE_MISMATCH"]],
    ["a default of the wrong type", 'default="x"', "<v/>", ["TYPE_MISMATCH"]],
  ])("%s", (_title, extra, xml, expected) => {
    expect(codes(integer(extra), xml)).toEqual(expected);
  });

  it("does not apply the default to a nil element", () => {
    const nil = '<v xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/>';
    expect(codes(integer('nillable="true" default="5"'), nil)).toEqual([]);
  });

  it("does not apply the fixed value to an element with children", () => {
    const mixed = `<xs:element name="v" fixed="x"><xs:complexType mixed="true"><xs:sequence>
      <xs:element name="b" minOccurs="0"/></xs:sequence></xs:complexType></xs:element>`;
    expect(codes(mixed, "<v/>")).toEqual([]);
    expect(codes(mixed, "<v><b/></v>")).toEqual(["TYPE_MISMATCH"]);
  });

  it("compares a fixed value after normalising whitespace", () => {
    expect(codes(integer('fixed="5"'), "<v> 5 </v>")).toEqual([]);
    expect(codes(integer('fixed="5"'), "<v>6</v>")).toEqual(["TYPE_MISMATCH"]);
    expect(codes('<xs:element name="v" type="xs:string" fixed="5"/>', "<v> 5 </v>")).toEqual([
      "TYPE_MISMATCH",
    ]);
  });

  it("is what a keyref refers with", () => {
    const schema = `
      <xs:element name="r">
        <xs:complexType><xs:sequence>
          <xs:element name="k" type="xs:int" maxOccurs="2"/>
          <xs:element name="f" type="xs:int" default="1"/>
        </xs:sequence></xs:complexType>
        <xs:key name="K"><xs:selector xpath="k"/><xs:field xpath="."/></xs:key>
        <xs:keyref name="F" refer="K"><xs:selector xpath="f"/><xs:field xpath="."/></xs:keyref>
      </xs:element>`;
    expect(codes(schema, "<r><k>1</k><k>2</k><f/></r>")).toEqual([]);
    expect(codes(schema, "<r><k>3</k><k>2</k><f/></r>")).toEqual(["REFERENCE_VIOLATION"]);
  });
});

describe("references with whitespace around them", () => {
  const schema = `
    <xs:element name="r"><xs:complexType>
      <xs:attribute name="id" type="xs:ID"/><xs:attribute name="ref" type="xs:IDREF"/>
    </xs:complexType></xs:element>`;

  it("are resolved after normalising", () => {
    expect(codes(schema, '<r id=" a " ref=" a "/>')).toEqual([]);
    expect(codes(schema, '<r id="a" ref=" b "/>')).toEqual(["UNRESOLVED_IDREF"]);
  });
});
