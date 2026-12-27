import { Checkr } from "@lib/core/main";

// All tests use Checkr (the public API) to exercise the full xsi:type path.
const checkr = new Checkr();

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeSchema(extra: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  ${extra}
</xs:schema>`;
}

// ─── 1. No xsi:type — existing behaviour unchanged ──────────────────────────

describe("xsi:type — no attribute present", () => {
  it("validates a concrete element without xsi:type normally", () => {
    const xsd = makeSchema(`
      <xs:element name="color" type="xs:string"/>
    `);
    const xml = `<color>red</color>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(true);
  });
});

// ─── 2. Abstract base type satisfied by xsi:type ────────────────────────────

describe("xsi:type — abstract base satisfied by derived type", () => {
  const xsd = makeSchema(`
    <xs:element name="shape" type="ShapeType"/>
    <xs:complexType name="ShapeType" abstract="true">
      <xs:sequence>
        <xs:element name="color" type="xs:string"/>
      </xs:sequence>
    </xs:complexType>
    <xs:complexType name="CircleType">
      <xs:complexContent>
        <xs:extension base="ShapeType">
          <xs:sequence>
            <xs:element name="radius" type="xs:decimal"/>
          </xs:sequence>
        </xs:extension>
      </xs:complexContent>
    </xs:complexType>
  `);

  it("accepts a valid derived type via xsi:type", () => {
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CircleType">
      <color>red</color>
      <radius>5.0</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects the abstract base without xsi:type", () => {
    const xml = `<shape><color>red</color></shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "ABSTRACT_ELEMENT")).toBe(true);
  });

  it("rejects xsi:type that is not derived from the declared type", () => {
    const xsdWithExtra = makeSchema(`
      <xs:element name="shape" type="ShapeType"/>
      <xs:complexType name="ShapeType" abstract="true">
        <xs:sequence>
          <xs:element name="color" type="xs:string"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="CircleType">
        <xs:complexContent>
          <xs:extension base="ShapeType">
            <xs:sequence>
              <xs:element name="radius" type="xs:decimal"/>
            </xs:sequence>
          </xs:extension>
        </xs:complexContent>
      </xs:complexType>
      <xs:complexType name="UnrelatedType">
        <xs:sequence>
          <xs:element name="foo" type="xs:string"/>
        </xs:sequence>
      </xs:complexType>
    `);
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="UnrelatedType">
      <foo>bar</foo>
    </shape>`;
    const result = checkr.validate(xml, xsdWithExtra);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "TYPE_MISMATCH")).toBe(true);
  });
});

// ─── 3. Unresolvable xsi:type value ─────────────────────────────────────────

describe("xsi:type — unresolvable type name", () => {
  it("returns TYPE_MISMATCH when the type is not in the schema", () => {
    const xsd = makeSchema(`
      <xs:element name="item" type="xs:string"/>
    `);
    const xml = `<item xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="NonExistent">hello</item>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "TYPE_MISMATCH")).toBe(true);
  });
});

// ─── 4. Derivation blocked by block attribute ────────────────────────────────

describe("xsi:type — derivation blocked by block attribute", () => {
  it("returns DERIVATION_BLOCKED when block='extension' prevents substitution", () => {
    const xsd = makeSchema(`
      <xs:element name="shape" type="ShapeType" block="extension"/>
      <xs:complexType name="ShapeType">
        <xs:sequence>
          <xs:element name="color" type="xs:string"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="CircleType">
        <xs:complexContent>
          <xs:extension base="ShapeType">
            <xs:sequence>
              <xs:element name="radius" type="xs:decimal"/>
            </xs:sequence>
          </xs:extension>
        </xs:complexContent>
      </xs:complexType>
    `);
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CircleType">
      <color>red</color>
      <radius>5.0</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DERIVATION_BLOCKED")).toBe(true);
  });

  it("returns DERIVATION_BLOCKED when block='#all' prevents substitution", () => {
    const xsd = makeSchema(`
      <xs:element name="shape" type="ShapeType" block="#all"/>
      <xs:complexType name="ShapeType">
        <xs:sequence>
          <xs:element name="color" type="xs:string"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="CircleType">
        <xs:complexContent>
          <xs:extension base="ShapeType">
            <xs:sequence>
              <xs:element name="radius" type="xs:decimal"/>
            </xs:sequence>
          </xs:extension>
        </xs:complexContent>
      </xs:complexType>
    `);
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CircleType">
      <color>red</color><radius>5</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DERIVATION_BLOCKED")).toBe(true);
  });
});

// ─── 5. Built-in xs: type on an anyType element ─────────────────────────────

describe("xsi:type — xs: built-in types are accepted", () => {
  it("accepts xsi:type='xs:string' without error for a simple string element", () => {
    const xsd = makeSchema(`
      <xs:element name="value" type="xs:string"/>
    `);
    const xml = `<value xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="xs:string">hello</value>`;
    // Built-in types are accepted as-is; normal validation continues unchanged.
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(true);
  });
});

// ─── 6. Namespace-prefix independence ───────────────────────────────────────

describe("xsi:type — namespace-prefix independence", () => {
  it("recognises xsi:type regardless of the namespace prefix used", () => {
    const xsd = makeSchema(`
      <xs:element name="shape" type="ShapeType"/>
      <xs:complexType name="ShapeType" abstract="true">
        <xs:sequence>
          <xs:element name="color" type="xs:string"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="CircleType">
        <xs:complexContent>
          <xs:extension base="ShapeType">
            <xs:sequence>
              <xs:element name="radius" type="xs:decimal"/>
            </xs:sequence>
          </xs:extension>
        </xs:complexContent>
      </xs:complexType>
    `);
    // Uses 'inst' instead of the conventional 'xsi' prefix.
    const xml = `<shape xmlns:inst="http://www.w3.org/2001/XMLSchema-instance" inst:type="CircleType">
      <color>blue</color>
      <radius>3.14</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

// ─── 7. Content validated against substituted type ──────────────────────────

describe("xsi:type — content validated against substituted type", () => {
  const xsd = makeSchema(`
    <xs:element name="shape" type="ShapeType"/>
    <xs:complexType name="ShapeType" abstract="true">
      <xs:sequence>
        <xs:element name="color" type="xs:string"/>
      </xs:sequence>
    </xs:complexType>
    <xs:complexType name="CircleType">
      <xs:complexContent>
        <xs:extension base="ShapeType">
          <xs:sequence>
            <xs:element name="radius" type="xs:decimal"/>
          </xs:sequence>
        </xs:extension>
      </xs:complexContent>
    </xs:complexType>
  `);

  it("rejects CircleType content where radius is not a decimal", () => {
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CircleType">
      <color>red</color>
      <radius>not-a-number</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "TYPE_MISMATCH")).toBe(true);
  });

  it("rejects CircleType content that is missing a required child from the base type", () => {
    const xml = `<shape xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CircleType">
      <radius>5.0</radius>
    </shape>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_REQUIRED_ELEMENT")).toBe(true);
  });
});

// ─── 8. Restriction-based derivation via xsi:type ───────────────────────────

describe("xsi:type — restriction-based derivation", () => {
  it("accepts a valid restriction-derived type via xsi:type", () => {
    const xsd = makeSchema(`
      <xs:element name="age" type="AgeBase"/>
      <xs:complexType name="AgeBase">
        <xs:sequence>
          <xs:element name="value" type="xs:integer"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="AdultAge">
        <xs:complexContent>
          <xs:restriction base="AgeBase">
            <xs:sequence>
              <xs:element name="value" type="xs:integer" minOccurs="1"/>
            </xs:sequence>
          </xs:restriction>
        </xs:complexContent>
      </xs:complexType>
    `);
    const xml = `<age xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="AdultAge">
      <value>25</value>
    </age>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(true);
  });

  it("returns DERIVATION_BLOCKED when block='restriction' prevents restriction-based substitution", () => {
    const xsd = makeSchema(`
      <xs:element name="age" type="AgeBase" block="restriction"/>
      <xs:complexType name="AgeBase">
        <xs:sequence>
          <xs:element name="value" type="xs:integer"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="AdultAge">
        <xs:complexContent>
          <xs:restriction base="AgeBase">
            <xs:sequence>
              <xs:element name="value" type="xs:integer" minOccurs="1"/>
            </xs:sequence>
          </xs:restriction>
        </xs:complexContent>
      </xs:complexType>
    `);
    const xml = `<age xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="AdultAge">
      <value>25</value>
    </age>`;
    const result = checkr.validate(xml, xsd);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DERIVATION_BLOCKED")).toBe(true);
  });
});

// ─── 9. Declared simple type ────────────────────────────────────────────────

describe.each(["xs", "xsd"])("xsi:type — declared simple type, prefix %s", (prefix) => {
  const schema = (declaration: string) =>
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="v" ${declaration}/>
      <xs:element name="r"><xs:complexType><xs:sequence><xs:element ref="v"/></xs:sequence></xs:complexType></xs:element>
      <xs:simpleType name="base"><xs:restriction base="xs:int"><xs:maxInclusive value="10"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="A"><xs:restriction base="base"><xs:enumeration value="1"/><xs:enumeration value="2"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="R"><xs:restriction base="A"><xs:enumeration value="1"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="B"><xs:restriction base="xs:string"><xs:maxLength value="3"/></xs:restriction></xs:simpleType>
      <xs:simpleType name="Nested"><xs:restriction><xs:simpleType><xs:restriction base="xs:int"/></xs:simpleType></xs:restriction></xs:simpleType>
      <xs:simpleType name="List"><xs:list itemType="A"/></xs:simpleType>
      <xs:simpleType name="Union"><xs:union memberTypes="A B"/></xs:simpleType>
      <xs:complexType name="E"><xs:simpleContent><xs:extension base="A"><xs:attribute name="a"/></xs:extension></xs:simpleContent></xs:complexType>
      <xs:complexType name="E2"><xs:simpleContent><xs:extension base="E"/></xs:simpleContent></xs:complexType>
      <xs:complexType name="C"><xs:sequence><xs:element name="x" minOccurs="0"/></xs:sequence></xs:complexType>
    </xs:schema>`.replace(/(<\/?|="|xmlns:)xs(?=[:=])/g, `$1${prefix}`);

  const codes = (declaration: string, type: string, value: string) => {
    const v = `<v xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="${type}">${value}</v>`;
    const [direct, byRef] = [v, `<r>${v}</r>`].map((xml) =>
      checkr.validate(xml, schema(declaration)).errors.map((error) => error.code),
    );
    expect(byRef).toEqual(direct);
    return direct;
  };

  it.each([
    ["A", "base", "9"],
    ["A", "base", "1"],
    ["A", "B", "x"],
    ["A", "List", "1 2"],
    ["A", "Union", "1"],
    ["A", "C", ""],
    ["xs:int", "B", "x"],
    ["xs:int", "B", "1"],
    ["xs:short", "A", "1"],
    ["xs:anySimpleType", "C", ""],
  ])("rejects for %s the type %s that does not derive from it", (declared, type, value) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual(["TYPE_MISMATCH"]);
  });

  it.each([
    ["A", "A", "2"],
    ["A", "R", "1"],
    ["A", "E", "2"],
    ["A", "E2", "2"],
    ["base", "R", "1"],
    ["xs:int", "R", "1"],
    ["xs:int", "Nested", "1"],
    ["xs:int", "E", "1"],
    ["xs:integer", "A", "1"],
    ["xs:decimal", "A", "1"],
    ["xs:anySimpleType", "A", "1"],
    ["xs:anySimpleType", "List", "1 2"],
    ["xs:anySimpleType", "Union", "1"],
    ["xs:anyType", "A", "1"],
    ["xs:anyType", "List", "1 2"],
    ["xs:anyType", "E", "1"],
    ["xs:anyType", "C", "<x/>"],
  ])("accepts for %s the derived type %s", (declared, type, value) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual([]);
  });

  it.each([
    ["A", "R", "2", "TYPE_MISMATCH"],
    ["A", "E", "9", "TYPE_MISMATCH"],
    ["A", "E2", "9", "TYPE_MISMATCH"],
    ["xs:int", "E", "9", "TYPE_MISMATCH"],
    ["xs:string", "B", "abcd", "RANGE_VIOLATION"],
  ])("checks for %s the facets of the derived type %s", (declared, type, value, code) => {
    expect(codes(`type="${declared}"`, type, value)).toEqual([code]);
  });

  it.each([
    ["A", "restriction", "R"],
    ["A", "#all", "R"],
    ["A", "extension", "E"],
    ["A", "extension", "E2"],
    ["xs:int", "restriction", "A"],
    ["A", "restriction", "base"],
  ])("reports for %s with block='%s' the type %s", (declared, block, type) => {
    expect(codes(`type="${declared}" block="${block}"`, type, "1")).toEqual(["DERIVATION_BLOCKED"]);
  });

  it.each([
    ["A", "#all", "A"],
    ["A", "extension", "R"],
    ["A", "restriction", "E"],
  ])("accepts for %s with block='%s' the type %s", (declared, block, type) => {
    expect(codes(`type="${declared}" block="${block}"`, type, "1")).toEqual([]);
  });
});

it("tells a type of the schema from the built-in one with the same name", () => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" targetNamespace="urn:t">
    <xs:element name="v" type="t:token"/>
    <xs:simpleType name="token"><xs:list itemType="xs:int"/></xs:simpleType>
    <xs:simpleType name="B"><xs:restriction base="xs:token"/></xs:simpleType>
  </xs:schema>`;
  const xml = `<v xmlns="urn:t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="B">1</v>`;
  expect(checkr.validate(xml, xsd).errors.map((error) => error.code)).toEqual(["TYPE_MISMATCH"]);
});

it("does not read the elements of a mixed type into xs:simpleContent that restricts it", () => {
  const xsd = makeSchema(`
    <xs:element name="v" type="M"/>
    <xs:complexType name="M" mixed="true"><xs:sequence><xs:element name="x" type="xs:string" minOccurs="0"/></xs:sequence></xs:complexType>
    <xs:complexType name="S"><xs:simpleContent><xs:restriction base="M">
      <xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType>
    </xs:restriction></xs:simpleContent></xs:complexType>`);
  const xml = `<v xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="S">text</v>`;
  expect(checkr.validate(xml, xsd).errors).toEqual([]);
});

// D is a simple type; E has xs:simpleContent, so it resolves through an extension
describe.each(["D", "E"])(
  "what the element declares next to its type, under xsi:type %s",
  (type) => {
    const xsd = (declaration: string) =>
      makeSchema(`
      <xs:element name="r"><xs:complexType><xs:sequence>
        <xs:element name="k" type="T" ${declaration}/>
      </xs:sequence></xs:complexType></xs:element>
      <xs:simpleType name="T"><xs:restriction base="xs:int"/></xs:simpleType>
      <xs:simpleType name="D"><xs:restriction base="T"><xs:maxInclusive value="9"/></xs:restriction></xs:simpleType>
      <xs:complexType name="E"><xs:simpleContent><xs:extension base="D"/></xs:simpleContent></xs:complexType>`);

    it.each([
      ['default="5"', "", "", []],
      ['default="5"', "", "4", []],
      ['fixed="5"', "", "", []],
      ['fixed="5"', "", "5", []],
      ['fixed="5"', "", "4", ["TYPE_MISMATCH"]],
      ['nillable="true"', 'xsi:nil="true"', "", []],
      ["", 'xsi:nil="true"', "", ["NIL_NOT_ALLOWED"]],
      ["", "", "", ["TYPE_MISMATCH"]],
    ])("checks %s with %s and the value '%s'", (declaration, nil, value, expected) => {
      const xml = `<r xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><k xsi:type="${type}" ${nil}>${value}</k></r>`;
      expect(checkr.validate(xml, xsd(declaration)).errors.map((e) => e.code)).toEqual(expected);
    });
  },
);
