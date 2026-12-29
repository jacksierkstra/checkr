import { Checkr } from "@lib/core/main";
import { XSDElement } from "@lib/types/xsd";
import { validateAttributes } from "@lib/validator/pipeline/steps/attributes";

describe("validateAttributes", () => {
  let parser: DOMParser;

  beforeEach(() => {
    parser = new DOMParser();
  });

  function createElement(tag: string, attributes: Record<string, string> = {}): Element {
    const attrString = Object.entries(attributes)
      .map(([key, value]) => `${key}="${value}"`)
      .join(" ");
    const xml = `<${tag} ${attrString}></${tag}>`;
    return parser.parseFromString(xml, "application/xml").documentElement!;
  }

  it("should pass when all required attributes are present", () => {
    const element = createElement("Item", { id: "123" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string", use: "required" }],
    };

    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should fail when a required attribute is missing", () => {
    const element = createElement("Item");
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string", use: "required" }],
    };

    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toMatch(/Missing required attribute 'id'/);
  });

  it("should validate fixed attributes correctly", () => {
    const element = createElement("Item", { category: "electronics" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "category", type: "xs:string", fixed: "books" }],
    };

    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toMatch(/must be fixed to 'books'/);
  });

  it("should validate integer attributes", () => {
    const element = createElement("Item", { price: "abc" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "price", type: "xs:integer" }],
    };

    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should return no errors when schema has no attributes (open model)", () => {
    const element = createElement("Item", { unknownAttr: "value" });
    const schema: XSDElement = { name: "Item" };

    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should report ATTRIBUTE_INVALID for undeclared attributes", () => {
    const element = createElement("Item", { id: "123", unknownAttr: "value" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string" }],
    };

    const errors = validateAttributes(element, schema);
    expect(
      errors.some((e) => e.code === "ATTRIBUTE_INVALID" && e.message.includes("unknownAttr")),
    ).toBe(true);
  });

  it("should not flag xmlns namespace declarations as unexpected", () => {
    const xml = `<Item xmlns:ex="http://example.com" id="123"></Item>`;
    const element = parser.parseFromString(xml, "application/xml").documentElement!;
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string" }],
    };

    const errors = validateAttributes(element, schema);
    expect(errors.filter((e) => e.message.includes("xmlns"))).toHaveLength(0);
  });

  it("should validate xs:decimal attribute type", () => {
    const element = createElement("Item", { price: "not-a-number" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "price", type: "xs:decimal" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should pass valid xs:decimal attribute", () => {
    const element = createElement("Item", { price: "3.14" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "price", type: "xs:decimal" }],
    };
    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should validate xs:date attribute type", () => {
    const element = createElement("Item", { created: "not-a-date" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "created", type: "xs:date" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should validate xs:boolean attribute type", () => {
    const element = createElement("Item", { active: "yes" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "active", type: "xs:boolean" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should treat absent optional attribute as present when schema provides a default", () => {
    const element = createElement("Item");
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "status", type: "xs:string", default: "active" }],
    };
    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should still require a required attribute even if a default is set", () => {
    const element = createElement("Item");
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string", use: "required", default: "auto" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.some((e) => e.code === "ATTRIBUTE_MISSING")).toBe(true);
  });

  it("should validate the default value against the declared type", () => {
    const element = createElement("Item");
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "count", type: "xs:integer", default: "not-an-int" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.some((e) => e.code === "ATTRIBUTE_INVALID")).toBe(true);
  });

  it("should apply default value for fixed check when attribute is absent", () => {
    const element = createElement("Item");
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "version", type: "xs:string", fixed: "1.0", default: "2.0" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.some((e) => e.code === "ATTRIBUTE_INVALID")).toBe(true);
  });

  it("should allow any attribute when schema has allowAnyAttribute (xs:anyAttribute)", () => {
    const element = createElement("Item", { id: "1", undeclared: "foo", extra: "bar" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "id", type: "xs:string" }],
      allowAnyAttribute: true,
    };
    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should validate xs:dateTime attribute type", () => {
    const element = createElement("Item", { created: "not-a-datetime" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "created", type: "xs:dateTime" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should pass valid xs:dateTime attribute", () => {
    const element = createElement("Item", { created: "2024-01-15T10:30:00Z" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "created", type: "xs:dateTime" }],
    };
    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should validate xs:positiveInteger attribute type", () => {
    const element = createElement("Item", { count: "0" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "count", type: "xs:positiveInteger" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should pass valid xs:NCName attribute", () => {
    const element = createElement("Item", { ref: "validName" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "ref", type: "xs:NCName" }],
    };
    expect(validateAttributes(element, schema)).toEqual([]);
  });

  it("should reject invalid xs:NCName attribute", () => {
    const element = createElement("Item", { ref: "1invalid" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "ref", type: "xs:NCName" }],
    };
    const errors = validateAttributes(element, schema);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].code).toBe("ATTRIBUTE_INVALID");
  });

  it("should reject prohibited attributes", () => {
    const element = createElement("Item", { status: "blocked" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [{ name: "status", type: "xs:string", use: "prohibited" }],
    };
    expect(validateAttributes(element, schema).some((e) => e.code === "ATTRIBUTE_INVALID")).toBe(
      true,
    );
  });

  it("should enforce minInclusive/maxInclusive on inline simpleType attributes", () => {
    const schema: XSDElement = {
      name: "score",
      attributes: [
        {
          name: "value",
          type: "xs:integer",
          use: "required",
          minInclusive: "0",
          maxInclusive: "100",
        },
      ],
    };
    // In-range value passes
    expect(validateAttributes(createElement("score", { value: "50" }), schema)).toEqual([]);
    // Below min fails
    const errLow = validateAttributes(createElement("score", { value: "-1" }), schema);
    expect(errLow.some((e) => e.code === "RANGE_VIOLATION")).toBe(true);
    // Above max fails
    const errHigh = validateAttributes(createElement("score", { value: "150" }), schema);
    expect(errHigh.some((e) => e.code === "RANGE_VIOLATION")).toBe(true);
  });

  it("should enforce minExclusive/maxExclusive on inline simpleType attributes", () => {
    const schema: XSDElement = {
      name: "temp",
      attributes: [
        { name: "celsius", type: "xs:decimal", minExclusive: "-273.15", maxExclusive: "1000" },
      ],
    };
    expect(validateAttributes(createElement("temp", { celsius: "0" }), schema)).toEqual([]);
    const errBoundary = validateAttributes(createElement("temp", { celsius: "-273.15" }), schema);
    expect(errBoundary.some((e) => e.code === "RANGE_VIOLATION")).toBe(true);
  });

  it("should validate inline simpleType facets on attributes", () => {
    const element = createElement("Item", { code: "C" });
    const schema: XSDElement = {
      name: "Item",
      attributes: [
        {
          name: "code",
          type: "xs:string",
          use: "optional",
          enumeration: ["A", "B"],
        },
      ],
    };
    expect(validateAttributes(element, schema).some((e) => e.code === "PATTERN_MISMATCH")).toBe(
      true,
    );
  });
});

describe("the value of an empty attribute", () => {
  function codes(attribute: string, xml: string) {
    const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="r"><xs:complexType>${attribute}</xs:complexType></xs:element>
    </xs:schema>`;
    return new Checkr().validate(xml, xsd).errors.map((error) => error.code);
  }
  const nonEmptyString = `<xs:attribute name="a"><xs:simpleType>
    <xs:restriction base="xs:string"><xs:minLength value="1"/></xs:restriction>
  </xs:simpleType></xs:attribute>`;

  it.each([
    ["xs:int", '<xs:attribute name="a" type="xs:int"/>', ["ATTRIBUTE_INVALID"]],
    ["xs:string with minLength 1", nonEmptyString, ["RANGE_VIOLATION"]],
    ["required xs:string", '<xs:attribute name="a" type="xs:string" use="required"/>', []],
    [
      "required xs:int",
      '<xs:attribute name="a" type="xs:int" use="required"/>',
      ["ATTRIBUTE_INVALID"],
    ],
    ["optional xs:string", '<xs:attribute name="a" type="xs:string"/>', []],
    ["xs:anyURI", '<xs:attribute name="a" type="xs:anyURI"/>', []],
    [
      "xs:int with a default",
      '<xs:attribute name="a" type="xs:int" default="1"/>',
      ["ATTRIBUTE_INVALID"],
    ],
  ])("is checked for %s", (_name, attribute, expected) => {
    expect(codes(attribute, '<r a=""/>')).toEqual(expected);
  });

  it("does not hide that a required attribute is absent", () => {
    const attribute = '<xs:attribute name="a" type="xs:string" use="required"/>';
    expect(codes(attribute, "<r/>")).toEqual(["ATTRIBUTE_MISSING"]);
  });
});
