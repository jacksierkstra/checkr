import { describe, expect, it } from "vitest";
import { Checkr } from "@lib/core/main.js";

const mistakes = (body: string, attributes = ""): unknown[] => {
  const xsd = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" ${attributes}>${body}</xs:schema>`;
  const { errors } = new Checkr().validate("<undeclared/>", xsd);
  const others = errors.filter(({ code }) => code !== "UNEXPECTED_ELEMENT");
  return others.map(({ code, actual }) => (code === "SCHEMA_INVALID" ? actual : code));
};

/** An occurrence as in a regular expression: "?", "*", "+" or "2,3". */
const occurs = (text = ""): string => {
  const range = { "?": "0,1", "*": "0,unbounded", "+": "1,unbounded" }[text] ?? text;
  const [min, max] = range.split(",");
  return text && `minOccurs="${min}" maxOccurs="${max}"`;
};
const el = (name: string, times?: string, type = "xs:int") =>
  `<xs:element name="${name}" type="${type}" ${occurs(times)}/>`;
const ref = (name: string, times?: string) => `<xs:element ref="${name}" ${occurs(times)}/>`;
const any = (namespace: string, times?: string, attributes = "") =>
  `<xs:any namespace="${namespace}" ${attributes} ${occurs(times)}/>`;
const seq = (body: string, times?: string) => `<xs:sequence ${occurs(times)}>${body}</xs:sequence>`;
const choice = (body: string, times?: string) => `<xs:choice ${occurs(times)}>${body}</xs:choice>`;
const all = (body: string, times?: string) => `<xs:all ${occurs(times)}>${body}</xs:all>`;
const type = (body: string, name = "T") =>
  `<xs:complexType name="${name}">${body}</xs:complexType>`;
const extend = (base: string, body: string) =>
  `<xs:complexContent><xs:extension base="${base}">${body}</xs:extension></xs:complexContent>`;
const group = (name: string, body: string) => `<xs:group name="${name}">${body}</xs:group>`;
const groupRef = (name: string, times?: string) => `<xs:group ref="${name}" ${occurs(times)}/>`;
const global = (name: string, attributes = "") => `<xs:element name="${name}" ${attributes}/>`;

const TARGET = 'targetNamespace="urn:t" xmlns="urn:t"';

describe("an element that can match two particles", () => {
  it.each([
    ["(a?, a)", seq(el("a", "?") + el("a")), ["a"]],
    ["(a*, b?, a)", seq(el("a", "*") + el("b", "?") + el("a")), ["a"]],
    ["(a{2,3}, a)", seq(el("a", "2,3") + el("a")), ["a"]],
    ["((a, b) | (a, c))", choice(seq(el("a") + el("b")) + seq(el("a") + el("c"))), ["a"]],
    ["((a, b?)+, b)", seq(seq(el("a") + el("b", "?"), "+") + el("b")), ["b"]],
    ["(a, b?, a?)+", seq(el("a") + el("b", "?") + el("a", "?"), "+"), ["a"]],
    [
      "the same name after different elements",
      seq(choice(seq(el("a") + el("c", "+")) + el("c", "+"), "+")),
      ["c"],
    ],
  ])("is rejected: %s", (_what, model, expected) => {
    expect([...new Set(mistakes(type(model)))]).toEqual(expected);
  });

  it.each([
    ["(a, a)", seq(el("a") + el("a"))],
    ["(a{2}, a)", seq(el("a", "2,2") + el("a"))],
    ["((a, b){2}, a)", seq(seq(el("a") + el("b"), "2,2") + el("a"))],
    ["(a?, b?)*", seq(el("a", "?") + el("b", "?"), "*")],
    ["(a{0}, a)", seq(el("a", "0,0") + el("a"))],
    ["(a | b)*", choice(el("a") + el("b"), "*")],
  ])("is accepted when there is only one: %s", (_what, model) => {
    expect(mistakes(type(model))).toEqual([]);
  });

  it("is found in groups, in an extension and in a type without a name", () => {
    expect(mistakes(group("g", seq(el("a", "?") + el("a"))))).toEqual(["a"]);
    const used = group("g", seq(el("a", "?")));
    expect(mistakes(used + type(seq(groupRef("g") + groupRef("g"))))).toEqual(["a"]);
    const base = type(seq(el("a", "?")), "B");
    expect(mistakes(base + type(extend("B", seq(el("a")))))).toEqual(["a"]);
    const inline = `<xs:element name="e"><xs:complexType>${seq(el("a", "?") + el("a"))}</xs:complexType></xs:element>`;
    expect(mistakes(inline)).toEqual(["a"]);
  });

  it("is found between a wildcard and an element or another wildcard", () => {
    const check = (body: string) => mistakes(global("a") + type(seq(body)), TARGET);
    expect(check(any("##any", "*") + ref("a"))).toEqual(["a"]);
    expect(check(ref("a", "?") + any("##targetNamespace"))).toEqual(["any"]);
    expect(check(any("urn:x urn:y", "?") + any("##other"))).toEqual(["any"]);
    expect(check(any("##other", "*") + ref("a"))).toEqual([]);
    expect(check(any("##local", "*") + ref("a"))).toEqual([]);
    expect(check(any("##local", "*") + el("b"))).toEqual(["b"]);
    expect(check(any("urn:x", "?") + any("urn:y"))).toEqual([]);
  });

  it("is not looked for with a wildcard of XSD 1.1", () => {
    expect(mistakes(type(seq(`<xs:any notQName="a" minOccurs="0"/>${el("a")}`)))).toEqual([]);
  });

  it("is found through a substitution group, unless `block` closes that", () => {
    const check = (head: string) =>
      mistakes(
        head +
          global("m", 'type="xs:int" substitutionGroup="h"') +
          type(choice(ref("h") + ref("m"))),
      );
    expect(check(global("h", 'type="xs:integer"'))).toEqual(["m"]);
    expect(check(global("h", 'type="xs:integer" block="substitution"'))).toEqual([]);
    expect(check(global("h", 'type="xs:integer" block="restriction"'))).toEqual([]);
    expect(check(global("h", 'type="xs:integer" block="extension"'))).toEqual(["m"]);
  });

  it("does not take longer with a high maxOccurs", () => {
    const model = seq(el("a", "1,100000") + el("b"), "100000,100000");
    const start = performance.now();
    expect(mistakes(type(model))).toEqual([]);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("is not guessed when a group is not loaded", () => {
    const loaded = `<xs:import namespace="urn:x"/>`;
    const model = seq(el("a", "?") + groupRef("x:g") + el("a"));
    expect(mistakes(loaded + type(model), 'xmlns:x="urn:x"')).toEqual([]);
  });
});

describe("elements with one name in one content model", () => {
  it.each([
    ["different types", type(seq(el("a") + el("b") + el("a", "", "xs:string"))), ["a"]],
    [
      "two types without a name",
      type(seq(`<xs:element name="a"><xs:complexType/></xs:element>`.repeat(2))),
      ["a"],
    ],
    [
      "a member of a substitution group",
      global("h") +
        global("a", 'type="xs:int" substitutionGroup="h"') +
        type(seq(ref("h") + el("b") + el("a", "", "xs:string"))),
      ["a"],
    ],
  ])("are rejected with %s", (_what, body, expected) => {
    expect(mistakes(body)).toEqual(expected);
  });

  it("are accepted with one type, or in different namespaces", () => {
    expect(mistakes(type(seq(el("a") + el("a"))))).toEqual([]);
    const inner = `<xs:element name="a"><xs:complexType/></xs:element>`;
    expect(mistakes(inner + type(seq(ref("a") + ref("a"))))).toEqual([]);
    expect(mistakes(global("a") + type(seq(ref("a") + el("a"))), TARGET)).toEqual([]);
  });
});

describe("an xs:all", () => {
  const g = group("g", all(el("a")));
  const base = type(all(el("a")), "B");
  it.each([
    ["in a sequence, by a group", g + type(seq(groupRef("g"))), ["all"]],
    ["that a group repeats", g + type(groupRef("g", "1,2")), ["all"]],
    ["in an extension of a type with elements", base + type(extend("B", all(el("b")))), ["all"]],
    ["that an extension adds elements to", base + type(extend("B", seq(el("b")))), ["all"]],
  ])("is rejected: %s", (_what, body, expected) => {
    expect([...new Set(mistakes(body))]).toEqual(expected);
  });

  it.each([
    ["as the group of a type", g + type(groupRef("g", "?"))],
    ["in an extension of an empty type", type("", "B") + type(extend("B", all(el("a"))))],
    ["in the base of an extension without elements", base + type(extend("B", ""))],
  ])("is accepted: %s", (_what, body) => {
    expect(mistakes(body)).toEqual([]);
  });
});

const restriction = (base: string, body: string) =>
  `<xs:complexContent><xs:restriction base="${base}">${body}</xs:restriction></xs:complexContent>`;
const declared = (attributes: string) => `<xs:element name="a" ${attributes}/>`;

/** A type B, and a type that restricts its content. */
const restrict = (base: string, own: string): string =>
  type(base, "B") + type(restriction("B", own), "R");

type Row = [what: string, base: string, own: string];

const rejects = (rows: Row[]) =>
  it.each(rows)("rejects %s", (_what, base, own) => {
    expect(mistakes(restrict(base, own))).toEqual(["B"]);
  });
const accepts = (rows: Row[]) =>
  it.each(rows)("accepts %s", (_what, base, own) => {
    expect(mistakes(restrict(base, own))).toEqual([]);
  });

const [a, b, c] = ["a", "b", "c"].map((name) => el(name));
const [optionalA, optionalB] = ["a", "b"].map((name) => el(name, "?"));

describe("an element that restricts an element", () => {
  rejects([
    ["a required element that becomes optional", seq(a + b), seq(optionalA + b)],
    ["a higher maxOccurs", seq(el("a", "1,2") + b), seq(el("a", "1,3") + b)],
    ["another name", seq(a), seq(b)],
    [
      "a type that does not derive from that of the base",
      seq(a),
      seq(declared('type="xs:string"')),
    ],
    ["nillable, when the base is not", seq(a), seq(declared('type="xs:int" nillable="true"'))],
    [
      "another fixed value",
      seq(declared('type="xs:int" fixed="1"')),
      seq(declared('type="xs:int" fixed="2"')),
    ],
    ["less block than the base", seq(declared('type="xs:int" block="extension"')), seq(a)],
  ]);
  accepts([
    ["the same content", seq(a + b), seq(a + b)],
    ["an optional element that becomes required", seq(optionalA + b), seq(a + b)],
    ["an optional element that is left out", seq(optionalA + b), seq(b)],
    ["a type that restricts that of the base", seq(a), seq(declared('type="xs:short"'))],
    [
      "the same fixed value, written differently",
      seq(declared('type="xs:int" fixed="1"')),
      seq(declared('type="xs:int" fixed="01"')),
    ],
  ]);
});

describe("a group that restricts a group", () => {
  rejects([
    ["a sequence with an element that the base does not have", seq(a), seq(a + b)],
    ["a sequence without a required element", seq(a + b), seq(a)],
    ["a sequence in another order", seq(a + b), seq(b + a)],
    ["a sequence that repeats more often", seq(a + b), seq(a + b, "1,2")],
    ["a choice with another alternative", choice(a + b), choice(a + c)],
    ["a choice for a sequence", seq(optionalA + optionalB), choice(a + b)],
    ["a sequence with more rounds than the choice has", choice(a + b), seq(a + b)],
    ["an xs:all without a required element", all(a + b), all(a)],
  ]);
  accepts([
    ["a choice with fewer alternatives", choice(a + b + c), choice(a + c)],
    ["a sequence for a choice that repeats", choice(a + b, "*"), seq(a + b)],
    ["a sequence for an xs:all, in any order", all(a + b), seq(b + a)],
    ["a sequence in a sequence that adds nothing", seq(a + b), seq(seq(a) + seq(b))],
    ["no content for an optional base", seq(a + b, "?"), ""],
  ]);
});

describe("an element that restricts a group", () => {
  rejects([
    ["an element that is no alternative", choice(a + b), seq(c)],
    ["an optional element for a required choice", choice(a + b), seq(optionalA)],
    [
      "an element that repeats more often than the choice",
      choice(a + b, "0,2"),
      seq(el("a", "0,3")),
    ],
  ]);
  // XSD 1.0 rejects the first three by the letter; see ADR-034
  accepts([
    ["an optional element for an optional choice", choice(a + b, "?"), seq(optionalA)],
    ["a repeated element for a repeated choice", choice(a + b, "*"), seq(el("a", "*"))],
    ["an optional element for an optional xs:all", all(a + optionalB, "?"), seq(optionalA)],
    ["one alternative of a choice", choice(a + b), seq(a)],
  ]);
});

describe("a wildcard in the base", () => {
  const LOCAL = "##local";
  rejects([
    ["an element in a namespace that it does not allow", seq(any("urn:x")), seq(a)],
    ["more elements than it allows", seq(any(LOCAL)), seq(a + b)],
    ["a wildcard with more namespaces", seq(any("urn:x")), seq(any("urn:x urn:y"))],
    ["a wildcard that checks less", seq(any(LOCAL)), seq(any(LOCAL, "", 'processContents="lax"'))],
    ["a wildcard for an element", seq(a), seq(any(LOCAL))],
  ]);
  accepts([
    ["elements that it allows", seq(any(LOCAL, "*")), seq(a + b)],
    ["a wildcard with fewer namespaces", seq(any("urn:x urn:y")), seq(any("urn:x"))],
    ["a wildcard that checks more", seq(any(LOCAL, "", 'processContents="skip"')), seq(any(LOCAL))],
  ]);
});

describe("a restriction in a schema with other declarations", () => {
  const heads =
    '<xs:element name="h" type="xs:int"/><xs:element name="m" type="xs:int" substitutionGroup="h"/>' +
    '<xs:element name="other" type="xs:int"/>';

  it("takes a member of a substitution group for its head, and nothing else", () => {
    expect(mistakes(heads + restrict(seq(ref("h")), seq(ref("m"))))).toEqual([]);
    expect(mistakes(heads + restrict(seq(ref("h")), seq(ref("other"))))).toEqual(["B"]);
  });

  it("looks inside a group", () => {
    const g = group("g", seq(a + b));
    const own = seq(groupRef("g"));
    expect(mistakes(g + restrict(seq(a + optionalB), own))).toEqual([]);
    expect(mistakes(g + restrict(seq(a), own))).toEqual(["B"]);
  });

  it("compares with what the base inherits", () => {
    const base = type(seq(a), "A");
    expect(mistakes(base + restrict(extend("A", seq(b)), seq(a + b)))).toEqual([]);
    expect(mistakes(base + restrict(extend("A", seq(b)), seq(b)))).toEqual(["B"]);
  });

  it("does not check what is not loaded, nor a restriction of xs:anyType", () => {
    const xsd = (base: string) => type(restriction(base, seq(a)));
    expect(mistakes(xsd("xs:anyType"))).toEqual([]);
    expect(mistakes(`<xs:import namespace="urn:o"/>${xsd("o:B")}`, 'xmlns:o="urn:o"')).toEqual([]);
  });

  it("reports each wrong restriction", () => {
    expect(mistakes(restrict(seq(a), seq(b)) + type(restriction("B", seq(c)), "S"))).toEqual([
      "B",
      "B",
    ]);
  });
});
