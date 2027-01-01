import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const schema = (body: string): string =>
  `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:t="urn:t" targetNamespace="urn:t">
    <xs:notation name="a" public="p"/>${body}
  </xs:schema>`;

const restriction = (base: string, values: string[]): string =>
  `<xs:restriction base="xs:${base}">${values.map((value) => `<xs:enumeration value="${value}"/>`).join("")}</xs:restriction>`;

describe.each(["1.0", "1.1"] as const)("a value that is a name, in XSD %s", (xsdVersion) => {
  const codesOf = (xml: string, body: string): string[] =>
    new Checkr({ xsdVersion }).validate(xml, schema(body)).errors.map(({ code }) => code);

  describe.each(["QName", "NOTATION"])("in an enumeration of xs:%s", (base) => {
    const body = `<xs:element name="r"><xs:simpleType>${restriction(base, ["t:a"])}</xs:simpleType></xs:element>`;
    const codes = (value: string, attributes = ""): string[] =>
      codesOf(`<t:r xmlns:t="urn:t" ${attributes}>${value}</t:r>`, body);

    it("may have another prefix for the same namespace", () => {
      expect(codes("t:a")).toEqual([]);
      expect(codes(" o:a ", 'xmlns:o="urn:t"')).toEqual([]);
      expect(codes("a", 'xmlns="urn:t"')).toEqual([]);
    });

    it("may not have another namespace", () => {
      expect(codes("a")).toEqual(["TYPE_MISMATCH"]);
      expect(codes("xml:a")).toEqual(["TYPE_MISMATCH"]);
      expect(codes("o:a", 'xmlns:o="urn:o"')).toEqual(["TYPE_MISMATCH"]);
    });

    it("may not have a prefix that is not declared", () => {
      expect(codes("o:a")).toContain("TYPE_MISMATCH");
    });
  });

  it("is compared in a list and a union as well", () => {
    const list = `<xs:simpleType name="l"><xs:list itemType="xs:QName"/></xs:simpleType>`;
    const union = `<xs:simpleType name="u"><xs:union memberTypes="xs:int xs:QName"/></xs:simpleType>`;
    for (const name of ["l", "u"]) {
      const type = restriction("x", ["t:a"]).replace("xs:x", `t:${name}`);
      const body = `${list}${union}<xs:element name="r"><xs:simpleType>${type}</xs:simpleType></xs:element>`;
      const codes = (namespace: string) =>
        codesOf(`<t:r xmlns:t="urn:t" xmlns:o="${namespace}">o:a</t:r>`, body);
      expect(codes("urn:t")).toEqual([]);
      expect(codes("urn:o")).toEqual(["TYPE_MISMATCH"]);
    }
  });

  it("is compared with a fixed value by its namespace", () => {
    const body = `<xs:element name="r" type="xs:QName" fixed="t:a"/>
      <xs:element name="s"><xs:complexType><xs:attribute name="q" type="xs:QName" fixed="t:a"/></xs:complexType></xs:element>`;
    for (const [namespace, count] of [
      ["urn:t", 0],
      ["urn:o", 1],
    ] as const) {
      const names = `xmlns:t="urn:t" xmlns:o="${namespace}"`;
      expect(codesOf(`<t:r ${names}>o:a</t:r>`, body)).toHaveLength(count);
      expect(codesOf(`<t:s ${names} q="o:a"/>`, body)).toHaveLength(count);
    }
  });

  it("has the prefixes of the schema when it is a default or an absent fixed value", () => {
    const type = `<xs:simpleType name="n">${restriction("QName", ["t:a"])}</xs:simpleType>`;
    const body = `${type}<xs:element name="r" type="t:n" default="t:a"/><xs:element name="s" type="t:n" fixed="t:a"/>`;
    for (const name of ["r", "s"])
      expect(codesOf(`<o:${name} xmlns:o="urn:t" xmlns:t="urn:o"/>`, body)).toEqual([]);
  });

  it("keeps the prefixes of the schema as the value of a key", () => {
    const body = `<xs:element name="r">
      <xs:complexType><xs:sequence>
        <xs:element name="i" maxOccurs="2"><xs:complexType><xs:attribute name="q" type="xs:QName" default="t:a"/></xs:complexType></xs:element>
      </xs:sequence></xs:complexType>
      <xs:unique name="u"><xs:selector xpath="i"/><xs:field xpath="@q"/></xs:unique>
    </xs:element>`;
    const codes = (namespace: string) =>
      codesOf(
        `<o:r xmlns:o="urn:t" xmlns:t="urn:x"><i/><i xmlns:z="${namespace}" q="z:a"/></o:r>`,
        body,
      );
    expect(codes("urn:t")).toHaveLength(1);
    expect(codes("urn:x")).toEqual([]);
  });
});
