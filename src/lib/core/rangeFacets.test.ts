import { Checkr } from "@lib/core/main";

const restrict = (base: string, facet: string, limit: string) =>
  `<xs:simpleType><xs:restriction base="xs:${base}"><xs:${facet} value="${limit}"/></xs:restriction></xs:simpleType>`;

const codes = (xml: string, declaration: string): (string | undefined)[] =>
  new Checkr()
    .validate(
      xml,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${declaration}</xs:schema>`,
    )
    .errors.map((error) => error.code);

const inElement = (type: string, value: string) =>
  codes(`<v>${value}</v>`, `<xs:element name="v">${type}</xs:element>`);

const inAttribute = (type: string, value: string) =>
  codes(
    `<v a="${value}"/>`,
    `<xs:element name="v"><xs:complexType><xs:attribute name="a">${type}</xs:attribute></xs:complexType></xs:element>`,
  );

describe.each([
  ["an element", inElement],
  ["an attribute", inAttribute],
])("range facets of %s", (_place, validate) => {
  it.each([
    [restrict("date", "maxInclusive", "2002-02-28"), "2002-02-28", "2002-03-01"],
    [restrict("date", "minExclusive", "2002-02-28"), "2002-03-01", "2002-02-28"],
    [
      restrict("dateTime", "maxExclusive", "2002-01-01T00:00:00Z"),
      "2002-01-01T00:59:00+01:00",
      "2002-01-01T00:00:00Z",
    ],
    [restrict("time", "minInclusive", "10:00:00"), "10:00:00", "09:59:59"],
    [restrict("gYear", "maxInclusive", "2002"), "2002", "2003"],
    [restrict("gYearMonth", "maxInclusive", "2002-02"), "2002-01", "2002-03"],
    [restrict("gMonth", "maxInclusive", "--02"), "--02", "--03"],
    [restrict("gMonthDay", "maxInclusive", "--02-28"), "--02-28", "--03-01"],
    [restrict("gDay", "minInclusive", "---28"), "---29", "---27"],
    [restrict("duration", "minInclusive", "P1M"), "P32D", "P27D"],
    [
      restrict("decimal", "minInclusive", "46766021207033325"),
      "46766021207033325.0",
      "46766021207033324.9",
    ],
    [restrict("float", "maxExclusive", "INF"), "1E38", "INF"],
  ])("applies %s", (type, inside, outside) => {
    expect(validate(type, inside)).toEqual([]);
    expect(validate(type, outside)).toEqual(["RANGE_VIOLATION"]);
  });

  it.each([
    // A month has 28 to 31 days, and a time without a timezone can be in any
    ["duration", "minInclusive", "P1M", "P30D"],
    ["dateTime", "maxInclusive", "2002-01-01T12:00:00Z", "2002-01-01T11:00:00"],
  ])("rejects an xs:%s without a certain order: %s=%s", (base, facet, limit, value) => {
    expect(validate(restrict(base, facet, limit), value)).toEqual(["RANGE_VIOLATION"]);
  });
});

it("applies range facets to the items of a list and the members of a union", () => {
  const early = restrict("date", "maxInclusive", "2002-02-28");
  const list = `<xs:simpleType><xs:list>${early}</xs:list></xs:simpleType>`;
  const union = `<xs:simpleType><xs:union memberTypes="xs:int">${early}</xs:union></xs:simpleType>`;
  expect(inElement(list, "2001-01-01 2002-02-28")).toEqual([]);
  expect(inElement(list, "2001-01-01 2002-03-01")).toEqual(["TYPE_MISMATCH"]);
  expect(inElement(union, "2002-02-28")).toEqual([]);
  expect(inElement(union, "2002-03-01")).toEqual(["TYPE_MISMATCH"]);
});

it("reports a value of the wrong type once", () => {
  expect(inElement(restrict("date", "maxInclusive", "2002-02-28"), "soon")).toEqual([
    "TYPE_MISMATCH",
  ]);
});
