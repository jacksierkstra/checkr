import { describe, expect, it } from "vitest";
import { compileXPath } from "@lib/xsd/xpath/compile.js";
import { Expression, NodeTest } from "@lib/xsd/xpath/expression.js";
import { StaticContext } from "@lib/xsd/xpath/names.js";

const PREFIXES: Record<string, string> = {
  xs: "http://www.w3.org/2001/XMLSchema",
  fn: "http://www.w3.org/2005/xpath-functions",
  p: "urn:p",
  q: "urn:p",
};

const CONTEXT: StaticContext = {
  namespaceOf: (prefix) => PREFIXES[prefix],
  elementNamespace: "urn:default",
  variables: ["value"],
};

const compile = (expression: string, context: Partial<StaticContext> = {}): Expression => {
  const result = compileXPath(expression, { ...CONTEXT, ...context });
  if ("error" in result) throw new Error(`${expression}: ${result.error}`);
  return result.expression;
};

const errorOf = (expression: string): string | undefined => {
  const result = compileXPath(expression, CONTEXT);
  return "error" in result ? result.error : undefined;
};

const integer = (value: string): Expression => ({ kind: "literal", type: "xs:integer", value });

const childStep = (test: NodeTest): Expression => ({
  kind: "step",
  axis: "child",
  test,
  predicates: [],
});

const child = (localName: string): Expression =>
  childStep({ kind: "element", name: { namespace: "urn:default", localName } });

const binary = (operator: string, left: Expression, right: Expression): Expression =>
  ({ kind: "binary", operator, left, right }) as Expression;

describe("words that are not reserved", () => {
  it("reads a hyphen as part of a name, unless a space comes before it", () => {
    expect(compile("a-b")).toEqual(child("a-b"));
    expect(compile("a - b")).toEqual(binary("-", child("a"), child("b")));
    expect(compile("a -b")).toEqual(binary("-", child("a"), child("b")));
  });

  it("reads an asterisk by its place", () => {
    const any = childStep({ kind: "element", name: {} });
    expect(compile("* * *")).toEqual(binary("*", any, any));
  });

  it.each(["if", "for", "some", "div", "and", "instance", "child", "node", "element"])(
    "reads %s as the name of an element",
    (name) => {
      expect(compile(name)).toEqual(child(name));
      expect(compile(`${name} and a`)).toEqual(binary("and", child(name), child("a")));
    },
  );

  it("reads div between two elements with that name", () => {
    expect(compile("div div div")).toEqual(binary("div", child("div"), child("div")));
  });

  it("skips comments, also nested ones", () => {
    expect(compile("(: a (: nested :) comment :) a (::) - (: x :) b")).toEqual(compile("a - b"));
  });
});

describe("precedence", () => {
  it.each([
    ["a or b and c", "a or (b and c)"],
    ["a = 1 and b = 2", "(a = 1) and (b = 2)"],
    ["1 to 2 + 3", "1 to (2 + 3)"],
    ["1 - 2 - 3", "(1 - 2) - 3"],
    ["1 + 2 * 3", "1 + (2 * 3)"],
    ["a * b | c", "a * (b union c)"],
    ["a union b intersect c except d", "a union ((b intersect c) except d)"],
    ["-a cast as xs:int", "(-a) cast as xs:int"],
    ["- - a", "-(-a)"],
    [
      "a cast as xs:int castable as xs:byte instance of xs:boolean",
      "((a cast as xs:int) castable as xs:byte) instance of xs:boolean",
    ],
    ["a cast as xs:int > b cast as xs:int", "(a cast as xs:int) > (b cast as xs:int)"],
    ["if (a) then b else c or d", "if (a) then b else (c or d)"],
    ["xs:date(a)", "a cast as xs:date?"],
    ["for $x in a, $y in $x return $y", "for $x in a return for $y in $x return $y"],
    ["some $x in a, $y in $x satisfies $y", "some $x in a satisfies some $y in $x satisfies $y"],
    ["fn:count(a)", "count(a)"],
    ["$value instance of xs:integer * 3 = 1", ""],
  ])("reads %s as %s", (expression, same) => {
    if (same) expect(compile(expression)).toEqual(compile(same));
    // A sign after a type always says how often it occurs
    else expect(errorOf(expression)).toBeDefined();
  });
});

describe("paths", () => {
  it.each([
    ["@p:a", "attribute::p:a"],
    ["@p:a", "@q:a"],
    ["..", "parent::node()"],
    ["a//b", "a/descendant-or-self::node()/child::b"],
    ["//b", "/descendant-or-self::node()/b"],
    ["attribute(a)", "attribute::attribute(a)"],
    ["a[1][b]", "child::a[1][child::b]"],
  ])("reads %s as %s", (expression, same) => {
    expect(compile(expression)).toEqual(compile(same));
  });

  it("gives a name without a prefix the default namespace, but not that of an attribute", () => {
    expect(compile("a", { elementNamespace: undefined })).toEqual(
      childStep({ kind: "element", name: { namespace: "", localName: "a" } }),
    );
    expect(compile("@a")).toMatchObject({ test: { name: { namespace: "", localName: "a" } } });
    expect(compile("*:a")).toEqual(childStep({ kind: "element", name: { localName: "a" } }));
    expect(compile("p:*")).toEqual(childStep({ kind: "element", name: { namespace: "urn:p" } }));
    expect(compile("@xml:lang")).toMatchObject({ test: { name: { localName: "lang" } } });
  });

  it("accepts every axis but that of namespaces", () => {
    for (const axis of ["ancestor", "ancestor-or-self", "following", "preceding-sibling"])
      expect(compile(`${axis}::*`)).toMatchObject({ kind: "step", axis });
    expect(errorOf("namespace::a")).toContain("namespace");
  });

  it("reads a slash alone as the root, unless a step can follow", () => {
    expect(compile("/")).toEqual({ kind: "root" });
    expect(compile("(/) * 5")).toEqual(binary("*", { kind: "root" }, integer("5")));
    expect(errorOf("/ * 5")).toBeDefined();
  });

  it("keeps the predicates of a step apart from those of another expression", () => {
    expect(compile("a[1]")).toEqual({ ...child("a"), predicates: [integer("1")] });
    expect(compile("(a)[1]")).toEqual({
      kind: "filter",
      base: child("a"),
      predicates: [integer("1")],
    });
  });

  it("reads node tests", () => {
    expect(compile("element(a, xs:date?)")).toMatchObject({
      test: { kind: "element", type: "xs:date", nillable: true },
    });
    expect(compile("processing-instruction('a')")).toEqual(compile("processing-instruction(a)"));
    expect(compile("text() | comment() | node()")).toBeDefined();
  });
});

describe("literals and types", () => {
  it.each([
    ["1", "xs:integer", "1"],
    [".5", "xs:decimal", ".5"],
    ["1.", "xs:decimal", "1."],
    ["1e-3", "xs:double", "1e-3"],
    [`"a""b'"`, "xs:string", `a"b'`],
    ["'it''s (: no comment :)'", "xs:string", "it's (: no comment :)"],
  ])("reads %s as %s", (expression, type, value) => {
    expect(compile(expression)).toEqual({ kind: "literal", type, value });
  });

  it("reads sequence types", () => {
    const typeOf = (type: string): unknown => compile(`. instance of ${type}`);
    expect(typeOf("xs:integer+")).toMatchObject({
      type: { item: { kind: "atomic", type: "xs:integer" }, occurrence: "+" },
    });
    expect(typeOf("item()*")).toMatchObject({ type: { item: { kind: "item" }, occurrence: "*" } });
    expect(typeOf("empty-sequence()")).toMatchObject({ type: { occurrence: "one" } });
    expect(typeOf("attribute(*, xs:untypedAtomic)")).toMatchObject({
      type: { item: { kind: "attribute", name: {}, type: "xs:untypedAtomic" } },
    });
  });

  it("finds a type without a prefix in the default element namespace", () => {
    expect(compile("1 cast as double", { elementNamespace: PREFIXES.xs })).toEqual(
      compile("1 cast as xs:double"),
    );
  });
});

describe("static errors", () => {
  // The first ones are from s3_12si04 and s3_12si05 of the W3C suite
  it.each([
    ["double('3' cast as float > 2)", "double()"],
    ['3 cast as "3" ?', '"3"'],
    ["((7>=6)", "ends"],
    ["@6='hi'", "6"],
    ["@p:kind 's' 'a'", "'s'"],
    ["@p:kind 1 2", "1"],
    ["@p:kind 1 <", "1"],
    ["12 5 2", "5"],
    ["3 cast as 3", "3"],
    ["string cast as string", "string"],
    ["string cast as 'string'", "'string'"],
    ["cast as decimal 3", "as"],
    ["3 cast as @p:kind > 1", "@"],
    ["6 > cast as decimal", "as"],
    ["3 cast 'as' decimal", "cast"],
    [")(", ")"],
    [">", ">"],
    ["@a < 5 AND @a > 0", "AND"],
    ["@a cast as xs1::double", "xs1"],
    ["", "ends"],
    ["a = b = c", "="],
    ["1 to 2 to 3", "to"],
    ["10div 3", "10"],
    ["a and", "ends"],
    ["a (: b", "comment"],
    ["'a", "string"],
    ["a # b", "#"],
    ["if (a) then b", "else"],
    ["some $x in a return $x", "satisfies"],
    ["foo::a", "foo"],
    ["element(p:*)", "p:*"],
    ["comment(a)", "a"],
    ["u:a", "u"],
    ["u:f()", "u"],
    ["p:count(a)", "p:count()"],
    ["unknown()", "unknown()"],
    ["toString()", "toString()"],
    ["count()", "count()"],
    ["true(1)", "true()"],
    ["xs:date()", "xs:date()"],
    ["xs:date(1, 2)", "xs:date()"],
    ["$other", "$other"],
    ["(for $x in a return $x) = $x", "$x"],
    ["for $x in $x return 1", "$x"],
    ["1 cast as p:mine", "p:mine"],
    ["1 cast as xs:unknown", "xs:unknown"],
    ["1 cast as xs:anyAtomicType", "xs:anyAtomicType"],
    ["xs:NMTOKENS(1)", "xs:NMTOKENS"],
    ["1 instance of xs:untyped", "xs:untyped"],
    ["a treat as xs:int", "treat as"],
    ["schema-element(a)", "schema-element()"],
    ["document-node()", "document-node()"],
  ])("rejects %s and names %s", (expression, part) => {
    expect(errorOf(expression)).toContain(part);
  });

  it("knows a variable by its namespace", () => {
    expect(compile("for $p:x in a return $q:x")).toBeDefined();
  });
});
