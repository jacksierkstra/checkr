import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

/** The offending text in each SCHEMA_INVALID error; any other code stays visible. */
const mistakes = (body: string, attributes = ""): unknown[] =>
  new Checkr()
    .validate(
      `<r xmlns="${/targetNamespace="(.*?)"/.exec(attributes)?.[1] ?? ""}"/>`,
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}<xs:element name="r"/></xs:schema>`,
    )
    .errors.map(({ code, actual }) => (code === "SCHEMA_INVALID" ? actual : code));

const simple = (name: string, content: string, attributes = "") =>
  `<xs:simpleType name="${name}" ${attributes}>${content}</xs:simpleType>`;
const restricted = (base: string) => `<xs:restriction base="${base}"/>`;
const list = (item: string) => `<xs:list itemType="${item}"/>`;
const union = (...members: string[]) => `<xs:union memberTypes="${members.join(" ")}"/>`;
const complex = (name: string, content: string, attributes = "") =>
  `<xs:complexType name="${name}" ${attributes}>${content}</xs:complexType>`;
const derive = (kind: "simple" | "complex", method: string, base: string, body = "") =>
  `<xs:${kind}Content><xs:${method} base="${base}">${body}</xs:${method}></xs:${kind}Content>`;
const extend = (base: string, body = "") => derive("complex", "extension", base, body);
const restrict = (base: string, body = "") => derive("complex", "restriction", base, body);
const element = (name: string, attributes = "") => `<xs:element name="${name}" ${attributes}/>`;
const attribute = (name: string, attributes = "") => `<xs:attribute name="${name}" ${attributes}/>`;
const sequence = (body: string) => `<xs:sequence>${body}</xs:sequence>`;
const group = (name: string, body: string) => `<xs:group name="${name}">${body}</xs:group>`;
const attributeGroup = (name: string, body: string) =>
  `<xs:attributeGroup name="${name}">${body}</xs:attributeGroup>`;
const groupRef = (name: string, attributes = "") => `<xs:group ref="${name}" ${attributes}/>`;
const attributeGroupRef = (name: string) => `<xs:attributeGroup ref="${name}"/>`;

describe("a declaration that leads back to itself", () => {
  it.each([
    ["a simple type", simple("a", restricted("a")), ["a"]],
    ["a complex type", complex("a", extend("b")) + complex("b", restrict("a")), ["a", "b"]],
    [
      "a substitution group",
      element("a", 'substitutionGroup="b"') + element("b", 'substitutionGroup="a"'),
      ["a", "b"],
    ],
    ["a group", group("a", sequence(sequence(groupRef("a")))), ["a"]],
    [
      "groups",
      group("a", sequence(groupRef("b"))) + group("b", sequence(groupRef("a"))),
      ["a", "b"],
    ],
    ["an attribute group", attributeGroup("a", attributeGroupRef("a")), ["a"]],
  ])("is rejected: %s", (_what, body, expected) => {
    expect(mistakes(body)).toEqual(expected);
  });

  const inner = `<xs:element name="e"><xs:complexType>${groupRef("a")}</xs:complexType></xs:element>`;
  it.each([
    ["a union", simple("a", union("a", "xs:int")) + element("e", 'type="a" default="1"')],
    ["a group through an element", group("a", sequence(inner))],
    [
      "a group that never occurs",
      group("a", sequence(groupRef("a", 'minOccurs="0" maxOccurs="0"'))),
    ],
  ])("is accepted: %s", (_what, body) => {
    expect(mistakes(body)).toEqual([]);
  });

  it("keeps PARSE_ERROR for a correct group that is not supported", () => {
    const loop = group(
      "a",
      sequence(
        `<xs:element name="e" minOccurs="0"><xs:complexType>${groupRef("a")}</xs:complexType></xs:element>`,
      ),
    );
    const user = `<xs:element name="u"><xs:complexType>${groupRef("a")}</xs:complexType></xs:element>`;
    expect(mistakes(loop + user)).toEqual(["PARSE_ERROR"]);
  });
});

describe("the final of a type", () => {
  const all = (attributes: string) =>
    simple("s", restricted("xs:int"), attributes) +
    simple("byRestriction", restricted("s")) +
    simple("byList", list("s")) +
    simple("byUnion", union("s"));

  it.each([
    ["restriction", 1],
    ["list", 1],
    ["union", 1],
    ["list union", 2],
    ["#all", 3],
    ["", 0],
  ])("%j forbids %i of the ways to derive a simple type", (final, count) => {
    expect(mistakes(all(`final="${final}"`))).toEqual(Array(count).fill("s"));
    expect(mistakes(all(""), `finalDefault="${final}"`)).toEqual(Array(count).fill("s"));
  });

  it.each([
    ["extension", extend("b"), ["b"]],
    ["extension", restrict("b"), []],
    ["restriction", restrict("b"), ["b"]],
    ["#all", extend("b"), ["b"]],
  ])("%s, for a complex type with %s", (final, content, expected) => {
    expect(mistakes(complex("b", "", `final="${final}"`) + complex("t", content))).toEqual(
      expected,
    );
  });

  it("wins over finalDefault", () => {
    const body = complex("b", "", 'final=""') + complex("t", extend("b"));
    expect(mistakes(body, 'finalDefault="#all"')).toEqual([]);
  });
});

describe("the base of a type", () => {
  const TYPES =
    simple("ints", list("xs:int")) +
    simple("lists", union("xs:int", "ints")) +
    complex("empty", "") +
    complex("elements", sequence(element("e"))) +
    complex("optional", sequence(element("e", 'minOccurs="0"'))) +
    complex("mixed", sequence(element("e", 'minOccurs="0"')), 'mixed="true"') +
    complex("value", derive("simple", "extension", "xs:int"));
  const inline = (base: string) => `<xs:simpleType>${restricted(base)}</xs:simpleType>`;
  const E2 = sequence(element("e2"));

  it.each([
    simple("t", restricted("value")),
    simple("t", list("value")),
    simple("t", union("xs:int", "value")),
    complex("t", restrict("value")),
    complex("t", extend("value", E2)),
  ])("cannot have simple content in a complex type: %s", (body) => {
    expect(mistakes(TYPES + body)).toEqual(["value"]);
  });

  it.each([
    ["xs:anyType", simple("t", restricted("xs:anyType"))],
    ["xs:anySimpleType", simple("t", restricted("xs:anySimpleType"))],
    ["ints", simple("t", list("ints"))],
    ["lists", simple("t", list("lists"))],
    ["xs:NMTOKENS", simple("t", list("xs:NMTOKENS"))],
    ["ints", complex("t", extend("ints"))],
    ["xs:string", complex("t", derive("simple", "restriction", "xs:string"))],
    ["elements", complex("t", derive("simple", "extension", "elements"))],
    ["elements", complex("t", derive("simple", "restriction", "elements", inline("xs:int")))],
    ["mixed", complex("t", derive("simple", "restriction", "mixed"))],
    ["value", complex("t", derive("simple", "restriction", "value", inline("xs:string")))],
    ["elements", complex("t", restrict("elements"))],
    ["optional", complex("t", restrict("optional"), 'mixed="true"')],
    ["mixed", complex("t", extend("mixed", E2))],
    ["elements", complex("t", extend("elements", E2), 'mixed="true"')],
  ])("%s does not fit %s", (base, body) => {
    expect(mistakes(TYPES + body)).toEqual([base]);
  });

  it.each([
    simple("t", list("xs:int")),
    complex("t", extend("xs:anyType")),
    complex("t", extend("empty", E2), 'mixed="true"'),
    complex("t", extend("mixed")),
    complex("t", extend("value", attribute("a"))),
    complex("t", restrict("optional")),
    complex("t", derive("simple", "extension", "value")),
    complex("t", derive("simple", "restriction", "value", inline("xs:byte"))),
    complex("t", derive("simple", "restriction", "mixed", inline("xs:int"))),
  ])("fits %s", (body) => {
    expect(mistakes(TYPES + body)).toEqual([]);
  });

  it("is not checked when it is not loaded", () => {
    const external = 'xmlns:o="urn:o"';
    const body =
      `<xs:import namespace="urn:o"/>${simple("s", restricted("o:x"))}${simple("l", list("o:x"))}` +
      complex("t", extend("o:x", E2 + attribute("a"))) +
      complex("u", restrict("o:x", attribute("a") + "<xs:anyAttribute/>")) +
      element("e", 'type="o:x" default="any"') +
      element("f", 'substitutionGroup="o:head" type="xs:int"');
    expect(mistakes(body, external)).toEqual([]);
  });
});

describe("the type of a member of a substitution group", () => {
  const TYPES =
    simple("s", restricted("xs:int")) +
    simple("u", union("s", "xs:boolean")) +
    complex("b", "") +
    complex("x", extend("b"));
  const pair = (head: string, member: string) =>
    TYPES + element("head", head) + element("m", `substitutionGroup="head" ${member}`);

  it.each([
    ['type="xs:int"', 'type="s"', []],
    ['type="xs:decimal"', 'type="s"', []],
    ['type="u"', 'type="s"', []],
    ['type="b"', 'type="x"', []],
    ["", 'type="x"', []],
    ['type="xs:int" final="#all"', "", []],
    ['type="s"', 'type="xs:int"', ["m"]],
    ['type="b"', 'type="s"', ["m"]],
    ['type="b"', "", []],
    ['type="b" final="extension"', 'type="x"', ["m"]],
    ['type="b" final="restriction"', 'type="x"', []],
    ['type="xs:int" final="restriction"', 'type="s"', ["m"]],
  ])("a head with %j and a member with %j give %j", (head, member, expected) => {
    expect(mistakes(pair(head, member))).toEqual(expected);
  });
});

describe("the attributes of a type", () => {
  it.each([
    ["one name twice", complex("t", attribute("a") + attribute("a")), ["a"]],
    [
      "two IDs",
      complex("t", attribute("a", 'type="xs:ID"') + attribute("b", 'type="xs:ID"')),
      ["b"],
    ],
    [
      "one of a group",
      attributeGroup("g", attribute("a")) + complex("t", attribute("a") + attributeGroupRef("g")),
      ["a"],
    ],
    [
      "one of the base",
      complex("b", attribute("a")) + complex("t", extend("b", attribute("a"))),
      ["a"],
    ],
    ["a complex type", complex("t", "") + attribute("a", 'type="t"'), ["t"]],
    [
      "another fixed value than the reference",
      attribute("a", 'fixed="1"') + complex("t", '<xs:attribute ref="a" fixed="2"/>'),
      ["2"],
    ],
    [
      "a default for a fixed reference",
      attribute("a", 'fixed="1"') + complex("t", '<xs:attribute ref="a" default="1"/>'),
      ["1"],
    ],
  ])("cannot have %s", (_what, body, expected) => {
    expect(mistakes(body)).toEqual(expected);
  });

  it("reports a mistake in a group once", () => {
    const body = attributeGroup("g", attribute("a") + attribute("a"));
    expect(
      mistakes(body + complex("t", attributeGroupRef("g")) + complex("u", extend("t"))),
    ).toEqual(["a"]);
  });

  it("may differ in namespace, or come from one group in two ways", () => {
    const body =
      attribute("a", 'type="xs:int" fixed="1"') +
      complex(
        "t",
        attribute("a") + '<xs:attribute ref="t:a" fixed="01"/><xs:attribute ref="xml:lang"/>',
      ) +
      attributeGroup("g", attribute("b")) +
      complex("u", attributeGroupRef("t:g") + attributeGroupRef("t:g"));
    expect(mistakes(body, 'targetNamespace="urn:t" xmlns:t="urn:t"')).toEqual([]);
  });

  it("cannot be declared in the namespace of xsi:type", () => {
    const xsi = 'targetNamespace="http://www.w3.org/2001/XMLSchema-instance"';
    expect(mistakes(attribute("a") + complex("t", attribute("b")), xsi)).toEqual(["a"]);
  });
});

describe("the attributes of a restriction", () => {
  const any = (namespace: string, processContents = "strict") =>
    `<xs:anyAttribute namespace="${namespace}" processContents="${processContents}"/>`;
  const BASE =
    attribute("need", 'type="xs:int" use="required"') +
    attribute("fix", 'type="xs:decimal" fixed="1"') +
    attribute("text", 'type="xs:string"');

  it.each([
    [attribute("need", 'type="xs:int"'), ["need"]],
    [attribute("need", 'use="prohibited"'), ["need"]],
    [attribute("need", 'type="xs:string" use="required"'), ["need"]],
    [attribute("need", 'use="required"'), ["need"]],
    [attribute("fix", 'type="xs:decimal"'), ["fix"]],
    [attribute("fix", 'type="xs:decimal" fixed="2"'), ["fix"]],
    [attribute("new"), ["new"]],
    [any("##any"), ["anyAttribute"]],
    ["", []],
    [attribute("need", 'type="xs:byte" use="required"'), []],
    [attribute("fix", 'type="xs:decimal" fixed="1.0"'), []],
    [attribute("text", 'use="prohibited"'), []],
    [attribute("text", 'type="xs:string" use="required"'), []],
  ])("%s give %j", (own, expected) => {
    expect(mistakes(complex("b", BASE) + complex("t", restrict("b", own)))).toEqual(expected);
  });

  it("can be any for xs:anyType", () => {
    expect(
      mistakes(complex("t", restrict("xs:anyType", attribute("a") + any("##any", "skip")))),
    ).toEqual([]);
  });

  it.each([
    ["##any", any("##other"), []],
    ["##any", any("##any", "skip"), ["anyAttribute"]],
    ["##other", any("##any"), ["anyAttribute"]],
    ["##other", any("##local"), ["anyAttribute"]],
    ["##other", any("urn:a"), []],
    ["##other", any("##other"), []],
    ["urn:a urn:b", any("urn:b"), []],
    ["urn:a urn:b", any("urn:c"), ["anyAttribute"]],
    ["urn:a urn:b", any("##other"), ["anyAttribute"]],
    ["##local", attribute("a"), []],
    ["##local", attribute("a", 'form="qualified"'), ["a"]],
  ])("a base with a wildcard for %s and %s give %j", (namespace, own, expected) => {
    const body = complex("b", any(namespace)) + complex("t", restrict("t:b", own));
    expect(mistakes(body, 'targetNamespace="urn:t" xmlns:t="urn:t"')).toEqual(expected);
  });
});

describe("a default or fixed value", () => {
  const TYPES =
    simple("id", restricted("xs:ID")) +
    complex("value", derive("simple", "extension", "xs:int")) +
    complex("mixed", sequence(element("e", 'minOccurs="0"')), 'mixed="true"') +
    complex("full", sequence(element("e")), 'mixed="true"') +
    complex("empty", "");

  it.each([
    ['type="xs:int" default="abc"', ["abc"]],
    ['type="xs:int" fixed="abc"', ["abc"]],
    ['type="xs:int" default=" 1 "', []],
    ['type="xs:ID" default="a"', ["a"]],
    ['type="id" fixed="a"', ["a"]],
    ['type="value" default="x"', ["x"]],
    ['type="value" default="1"', []],
    ['type="mixed" default="x"', []],
    ['type="full" default="x"', ["x"]],
    ['type="empty" default="x"', ["x"]],
    ['default="x"', []],
  ])("on an element with %s gives %j", (attributes, expected) => {
    expect(mistakes(TYPES + element("e", attributes))).toEqual(expected);
  });

  it.each([
    ['type="xs:int" default="abc"', ["abc"]],
    ['type="xs:boolean" use="required" fixed="yes"', ["yes"]],
    ['type="id" fixed="a"', ["a"]],
    ['type="xs:NMTOKENS" default="a b"', []],
    ['default="x"', []],
  ])("on an attribute with %s gives %j", (attributes, expected) => {
    expect(mistakes(TYPES + complex("t", attribute("a", attributes)))).toEqual(expected);
  });

  it("is checked against the type of what is referred to, before fixed values are compared", () => {
    const body = attribute("a", 'type="xs:int" fixed="1"');
    expect(mistakes(body + complex("t", '<xs:attribute ref="a" fixed="x"/>'))).toEqual(["x"]);
  });
});
