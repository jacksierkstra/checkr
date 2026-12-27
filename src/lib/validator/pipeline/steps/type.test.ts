import { Checkr } from "@lib/core/main";
import { XSDElement } from "@lib/types/xsd";
import { validateType } from "@lib/validator/pipeline/steps/type";

describe("validateType step", () => {
  let parser: DOMParser;

  beforeEach(() => {
    parser = new DOMParser();
  });

  function createElementWithText(tagName: string, text: string): Element {
    const xml = `<${tagName}>${text}</${tagName}>`;
    return parser.parseFromString(xml, "application/xml").documentElement!;
  }

  it("should skip validation if no type is specified", () => {
    const node = createElementWithText("Test", "any content");
    const schemaElement: XSDElement = { name: "Test" }; // no type
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should handle enumerations correctly", () => {
    const nodeValid = createElementWithText("Status", "Approved");
    const nodeInvalid = createElementWithText("Status", "InvalidValue");

    const schemaElement: XSDElement = {
      name: "Status",
      type: "xs:string",
      enumeration: ["Pending", "Approved", "Rejected"],
    };

    // Valid enumeration
    const validErrors = validateType(nodeValid, schemaElement);
    expect(validErrors).toEqual([]);

    // Invalid enumeration
    const invalidErrors = validateType(nodeInvalid, schemaElement);
    expect(invalidErrors).toHaveLength(1);
    expect(invalidErrors[0].message).toMatch(/must be one of \[Pending, Approved, Rejected\]/);
  });

  it("should validate xs:string (accept everything)", () => {
    const node = createElementWithText("Test", "hello world");
    const schemaElement: XSDElement = { name: "Test", type: "xs:string" };
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should validate xs:integer - success", () => {
    const node = createElementWithText("Age", "123");
    const schemaElement: XSDElement = { name: "Age", type: "xs:integer" };
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should validate xs:integer - fail", () => {
    const node = createElementWithText("Age", "12x3");
    const schemaElement: XSDElement = { name: "Age", type: "xs:integer" };
    const errors = validateType(node, schemaElement);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
  });

  it("should validate xs:decimal - success", () => {
    const node = createElementWithText("Price", "12.34");
    const schemaElement: XSDElement = { name: "Price", type: "xs:decimal" };
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should validate xs:decimal - fail", () => {
    const node = createElementWithText("Price", "abc");
    const schemaElement: XSDElement = { name: "Price", type: "xs:decimal" };
    const errors = validateType(node, schemaElement);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
  });

  it("should validate xs:boolean - success (true)", () => {
    const node = createElementWithText("Flag", "true");
    const schemaElement: XSDElement = { name: "Flag", type: "xs:boolean" };
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should validate xs:boolean - fail", () => {
    const node = createElementWithText("Flag", "not_boolean");
    const schemaElement: XSDElement = { name: "Flag", type: "xs:boolean" };
    const errors = validateType(node, schemaElement);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
  });

  it("should validate xs:date - success", () => {
    const node = createElementWithText("BirthDate", "2023-03-01");
    const schemaElement: XSDElement = { name: "BirthDate", type: "xs:date" };
    const errors = validateType(node, schemaElement);
    expect(errors).toEqual([]);
  });

  it("should validate xs:date - fail", () => {
    const node = createElementWithText("BirthDate", "March 1, 2023");
    const schemaElement: XSDElement = { name: "BirthDate", type: "xs:date" };
    const errors = validateType(node, schemaElement);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("TYPE_MISMATCH");
  });

  describe("numeric constraints", () => {
    it("should pass when value satisfies minInclusive", () => {
      const node = createElementWithText("Score", "5");
      const schema: XSDElement = { name: "Score", type: "xs:integer", minInclusive: 5 };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should fail when value is below minInclusive", () => {
      const node = createElementWithText("Score", "4");
      const schema: XSDElement = { name: "Score", type: "xs:integer", minInclusive: 5 };
      const errors = validateType(node, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("RANGE_VIOLATION");
      expect(errors[0].message).toMatch(/greater than or equal to 5/);
    });

    it("should pass when value satisfies maxInclusive", () => {
      const node = createElementWithText("Score", "10");
      const schema: XSDElement = { name: "Score", type: "xs:integer", maxInclusive: 10 };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should fail when value exceeds maxInclusive", () => {
      const node = createElementWithText("Score", "11");
      const schema: XSDElement = { name: "Score", type: "xs:integer", maxInclusive: 10 };
      const errors = validateType(node, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("RANGE_VIOLATION");
      expect(errors[0].message).toMatch(/less than or equal to 10/);
    });

    it("should fail when value equals minExclusive boundary", () => {
      const node = createElementWithText("Score", "0");
      const schema: XSDElement = { name: "Score", type: "xs:integer", minExclusive: 0 };
      const errors = validateType(node, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("RANGE_VIOLATION");
      expect(errors[0].message).toMatch(/greater than 0/);
    });

    it("should fail when value equals maxExclusive boundary", () => {
      const node = createElementWithText("Score", "100");
      const schema: XSDElement = { name: "Score", type: "xs:integer", maxExclusive: 100 };
      const errors = validateType(node, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("RANGE_VIOLATION");
      expect(errors[0].message).toMatch(/less than 100/);
    });

    it("should accumulate multiple numeric constraint violations", () => {
      const node = createElementWithText("Score", "-5");
      const schema: XSDElement = {
        name: "Score",
        type: "xs:integer",
        minInclusive: 0,
        maxInclusive: 100,
      };
      const errors = validateType(node, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("RANGE_VIOLATION");
    });

    it("should work with xs:decimal and minInclusive + maxExclusive together", () => {
      const node = createElementWithText("Rate", "0.5");
      const schema: XSDElement = {
        name: "Rate",
        type: "xs:decimal",
        minInclusive: 0,
        maxExclusive: 1,
      };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should skip numeric constraints when the value fails type validation", () => {
      // 'abc' fails xs:integer type check; numeric constraints should not add extra errors
      const node = createElementWithText("Score", "abc");
      const schema: XSDElement = {
        name: "Score",
        type: "xs:integer",
        minInclusive: 0,
        maxInclusive: 100,
      };
      const errors = validateType(node, schema);
      // Only one type mismatch error, not additional range errors
      expect(errors).toHaveLength(1);
      expect(errors[0].code).toBe("TYPE_MISMATCH");
    });
  });

  describe("facets on every numeric base type", () => {
    const big = BigInt("9223372036854775806");

    it.each<[string, string, Partial<XSDElement>, boolean]>([
      ["xs:int", "4", { minInclusive: 5 }, false],
      ["xs:int", "+5", { minInclusive: 5 }, true],
      ["xs:long", "4", { minInclusive: 5 }, false],
      ["xs:positiveInteger", "11", { maxInclusive: 10 }, false],
      ["xs:integer", "1234", { totalDigits: 3 }, false],
      ["xs:integer", "-0123", { totalDigits: 3 }, true],
      ["xs:decimal", "+1.50", { totalDigits: 2, fractionDigits: 1 }, true],
      ["xs:double", "1.5E3", { minInclusive: 1000 }, true],
      ["xs:double", "INF", { maxInclusive: 10 }, false],
      ["xs:double", "NaN", { maxInclusive: 10 }, false],
      // Exact above 2^53, where a number would round both sides to the same value
      ["xs:long", "9223372036854775807", { minExclusive: big }, true],
      ["xs:long", "9223372036854775807", { maxInclusive: big }, false],
    ])("%s '%s' with %o → valid: %s", (type, value, facets, valid) => {
      const errors = validateType(createElementWithText("F", value), {
        name: "F",
        type,
        ...facets,
      });
      expect(errors.map((e) => e.code)).toEqual(valid ? [] : ["RANGE_VIOLATION"]);
    });
  });

  it("applies the digit facets of a named type", () => {
    const xsd = `
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="F" type="Price"/>
        <xs:simpleType name="Price">
          <xs:restriction base="xs:decimal">
            <xs:totalDigits value="4"/><xs:fractionDigits value="2"/>
          </xs:restriction>
        </xs:simpleType>
      </xs:schema>`;
    const codes = (xml: string) => new Checkr().validate(xml, xsd).errors.map((e) => e.code);
    expect(codes("<F>12.34</F>")).toEqual([]);
    expect(codes("<F>.345</F>")).toEqual(["RANGE_VIOLATION"]);
    expect(codes("<F>12345</F>")).toEqual(["RANGE_VIOLATION"]);
  });

  it("matches a pattern against the whole value", () => {
    const schema: XSDElement = { name: "F", type: "xs:float", pattern: "\\d{2}E|\\d{2}E-\\d" };
    const codes = (value: string) =>
      validateType(createElementWithText("F", value), schema).map((e) => e.code);
    expect(codes("54E-1")).toEqual([]);
    expect(codes("9113754E-14")).toEqual(["PATTERN_MISMATCH"]);
  });

  it("checks xs:NOTATION against the declared notations", () => {
    const schema: XSDElement = { name: "F", type: "xs:NOTATION", notations: ["jpeg"] };
    const codes = (value: string) =>
      validateType(createElementWithText("F", value), schema).map((e) => e.code);
    expect(codes("jpeg")).toEqual([]);
    expect(codes("gif")).toEqual(["TYPE_MISMATCH"]);
    expect(codes("1a")).toEqual(["TYPE_MISMATCH"]);
  });

  it("should surface an invalid regex pattern as an error", () => {
    const node = createElementWithText("Code", "ABC");
    const schema: XSDElement = { name: "Code", type: "xs:string", pattern: "[invalid(" };
    const errors = validateType(node, schema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("PATTERN_MISMATCH");
    expect(errors[0].message).toMatch(/invalid pattern/);
  });

  describe("xs:list validation", () => {
    it("should pass valid list of integers", () => {
      const node = createElementWithText("Scores", "1 2 3 42");
      const schema: XSDElement = { name: "Scores", listItemType: "xs:integer" };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should fail when a list item fails its type", () => {
      const node = createElementWithText("Scores", "1 abc 3");
      const schema: XSDElement = { name: "Scores", listItemType: "xs:integer" };
      const errors = validateType(node, schema);
      expect(errors.length).toBe(1);
      expect(errors[0].code).toBe("TYPE_MISMATCH");
      expect(errors[0].message).toMatch(/abc/);
    });

    it("should pass an empty list", () => {
      const node = createElementWithText("Scores", "");
      const schema: XSDElement = { name: "Scores", listItemType: "xs:integer" };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should report multiple invalid list items", () => {
      const node = createElementWithText("Tags", "valid1 1invalid 2alsoInvalid");
      const schema: XSDElement = { name: "Tags", listItemType: "xs:NCName" };
      const errors = validateType(node, schema);
      expect(errors.length).toBe(2);
    });
  });

  describe("xs:union validation", () => {
    it("should pass when value matches first member type", () => {
      const node = createElementWithText("Value", "42");
      const schema: XSDElement = { name: "Value", unionMemberTypes: ["xs:integer", "xs:string"] };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should pass when value matches second member type", () => {
      const node = createElementWithText("Value", "hello");
      const schema: XSDElement = { name: "Value", unionMemberTypes: ["xs:integer", "xs:string"] };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should fail when value matches no member type", () => {
      const node = createElementWithText("Value", "not-a-date");
      const schema: XSDElement = {
        name: "Value",
        unionMemberTypes: ["xs:integer", "xs:date"],
      };
      const errors = validateType(node, schema);
      expect(errors.length).toBe(1);
      expect(errors[0].code).toBe("TYPE_MISMATCH");
    });

    it("should pass when value is valid for one of multiple numeric types", () => {
      const node = createElementWithText("Num", "2023-01-01");
      const schema: XSDElement = {
        name: "Num",
        unionMemberTypes: ["xs:integer", "xs:date"],
      };
      expect(validateType(node, schema)).toEqual([]);
    });
  });

  it("should fail when xs:length constraint is violated", () => {
    const node = createElementWithText("Code", "AB");
    const schema: XSDElement = { name: "Code", type: "xs:string", length: 5 };
    const errors = validateType(node, schema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("RANGE_VIOLATION");
    expect(errors[0].message).toMatch(/exactly 5 characters/);
  });

  it("should pass when value length matches xs:length exactly", () => {
    const node = createElementWithText("Code", "ABCDE");
    const schema: XSDElement = { name: "Code", type: "xs:string", length: 5 };
    expect(validateType(node, schema)).toEqual([]);
  });

  it("should fail when xs:totalDigits constraint is exceeded", () => {
    const node = createElementWithText("Price", "1234.56");
    const schema: XSDElement = { name: "Price", type: "xs:decimal", totalDigits: 5 };
    const errors = validateType(node, schema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("RANGE_VIOLATION");
    expect(errors[0].message).toMatch(/total digits/);
  });

  it("should fail when xs:fractionDigits constraint is exceeded", () => {
    const node = createElementWithText("Price", "3.14159");
    const schema: XSDElement = { name: "Price", type: "xs:decimal", fractionDigits: 2 };
    const errors = validateType(node, schema);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("RANGE_VIOLATION");
    expect(errors[0].message).toMatch(/fraction digits/);
  });

  it("should pass valid decimal within totalDigits and fractionDigits constraints", () => {
    const node = createElementWithText("Price", "123.45");
    const schema: XSDElement = {
      name: "Price",
      type: "xs:decimal",
      totalDigits: 6,
      fractionDigits: 2,
    };
    expect(validateType(node, schema)).toEqual([]);
  });

  describe("additional built-in types", () => {
    it.each([
      ["xs:long", "9223372036854775807", true],
      ["xs:long", "not-a-number", false],
      ["xs:int", "2147483647", true],
      ["xs:int", "2147483648", false],
      ["xs:int", "-2147483648", true],
      ["xs:short", "32767", true],
      ["xs:short", "32768", false],
      ["xs:byte", "127", true],
      ["xs:byte", "128", false],
      ["xs:byte", "-128", true],
      ["xs:unsignedLong", "0", true],
      ["xs:unsignedLong", "-1", false],
      ["xs:unsignedInt", "4294967295", true],
      ["xs:unsignedInt", "4294967296", false],
      ["xs:unsignedShort", "65535", true],
      ["xs:unsignedShort", "65536", false],
      ["xs:unsignedByte", "255", true],
      ["xs:unsignedByte", "256", false],
      ["xs:nonNegativeInteger", "0", true],
      ["xs:nonNegativeInteger", "-1", false],
      ["xs:positiveInteger", "1", true],
      ["xs:positiveInteger", "0", false],
      ["xs:negativeInteger", "-1", true],
      ["xs:negativeInteger", "0", false],
      ["xs:nonPositiveInteger", "0", true],
      ["xs:nonPositiveInteger", "1", false],
      ["xs:dateTime", "2023-01-01T12:00:00", true],
      ["xs:dateTime", "2023-01-01T12:00:00Z", true],
      ["xs:dateTime", "2023-01-01T12:00:00+05:30", true],
      ["xs:dateTime", "2023-01-01", false],
      ["xs:time", "12:00:00", true],
      ["xs:time", "12:00:00Z", true],
      ["xs:time", "not-a-time", false],
      ["xs:anyURI", "http://example.com", true],
      ["xs:normalizedString", "hello world", true],
      ["xs:normalizedString", "hello\tworld", false],
      ["xs:token", "hello world", true],
      ["xs:token", "hello\tworld", false],
      ["xs:token", "double  space", false],
      ["xs:NMTOKEN", "valid-token", true],
      ["xs:NMTOKEN", "invalid token", false],
      ["xs:NCName", "validName", true],
      ["xs:NCName", "1invalid", false],
      ["xs:NCName", "invalid:name", false],
      // New types
      ["xs:Name", "valid:Name", true],
      ["xs:Name", "1invalid", false],
      ["xs:language", "en", true],
      ["xs:language", "en-GB", true],
      ["xs:language", "zh-Hant-TW", true],
      ["xs:language", "not valid!", false],
      ["xs:NMTOKENS", "foo bar baz", true],
      ["xs:NMTOKENS", "foo", true],
      ["xs:NMTOKENS", "foo bar!", false],
      ["xs:duration", "P1Y2M3DT4H5M6S", true],
      ["xs:duration", "PT30S", true],
      ["xs:duration", "P1Y", true],
      ["xs:duration", "not-duration", false],
      ["xs:gYear", "2024", true],
      ["xs:gYear", "2024Z", true],
      ["xs:gYear", "abc", false],
      ["xs:gYearMonth", "2024-01", true],
      ["xs:gYearMonth", "2024-1", false],
      ["xs:gMonth", "--03", true],
      ["xs:gMonth", "-03", false],
      ["xs:gDay", "---15", true],
      ["xs:gDay", "--15", false],
      ["xs:gMonthDay", "--03-15", true],
      ["xs:gMonthDay", "03-15", false],
      ["xs:hexBinary", "DEADBEEF", true],
      ["xs:hexBinary", "deadbeef", true],
      ["xs:hexBinary", "DEF", false],
      ["xs:hexBinary", "GG", false],
      ["xs:base64Binary", "SGVsbG8=", true],
      ["xs:base64Binary", "SGVsbG8gV29ybGQ=", true],
      ["xs:base64Binary", "!!!not-base64!!!", false],
    ])("type %s with value '%s' → valid: %s", (type: string, value: string, valid: boolean) => {
      const node = createElementWithText("Field", value);
      const schema: XSDElement = { name: "Field", type };
      const errors = validateType(node, schema);
      if (valid) {
        expect(errors).toEqual([]);
      } else {
        expect(errors.length).toBeGreaterThan(0);
        expect(errors[0].code).toBe("TYPE_MISMATCH");
      }
    });
  });

  describe("xsi:nil support", () => {
    function createNilElement(tag: string, nilValue: string): Element {
      const xml = `<${tag} xsi:nil="${nilValue}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></${tag}>`;
      return parser.parseFromString(xml, "application/xml").documentElement!;
    }

    it("should skip type validation when xsi:nil=true and element is nillable", () => {
      const node = createNilElement("Age", "true");
      const schema: XSDElement = { name: "Age", type: "xs:integer", nillable: true };
      expect(validateType(node, schema)).toEqual([]);
    });

    it("should emit NIL_NOT_ALLOWED when xsi:nil=true and element is not nillable", () => {
      const node = createNilElement("Age", "true");
      const schema: XSDElement = { name: "Age", type: "xs:integer" };
      const errors = validateType(node, schema);
      expect(errors.length).toBe(1);
      expect(errors[0].code).toBe("NIL_NOT_ALLOWED");
    });

    it("should not treat xsi:nil=false as nil — normal type validation applies", () => {
      const doc = parser.parseFromString(
        `<Age xsi:nil="false" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">42</Age>`,
        "application/xml",
      );
      const node = doc.documentElement!;
      const schema: XSDElement = { name: "Age", type: "xs:integer", nillable: true };
      expect(validateType(node, schema)).toEqual([]);
    });
  });
});
