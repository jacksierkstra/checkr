import { describe, expect, it } from "vitest";
import { compileXPath } from "@lib/xsd/xpath/compile.js";
import { evaluateXPath } from "@lib/xsd/xpath/evaluate.js";
import { FUNCTIONS } from "@lib/xsd/xpath/functions.js";
import { AtomicValue, DynamicContext, XPathNode } from "@lib/xsd/xpath/item.js";
import { LIBRARY } from "@lib/xsd/xpath/library.js";

const PREFIXES: Record<string, string> = {
  xs: "http://www.w3.org/2001/XMLSchema",
  p: "urn:p",
};

const isDeclaration = ({ name }: Attr): boolean => /^xmlns(:|$)/.test(name);

const KINDS: Record<number, XPathNode["kind"]> = {
  1: "element",
  2: "attribute",
  3: "text",
  7: "processing-instruction",
  8: "comment",
};

/** The tree of a document. A `t-` attribute gives the type of the attribute after the hyphen, and `t` that of its element. */
const nodeFrom = (node: Node, parent?: XPathNode): XPathNode => {
  const element = node.nodeType === 1 ? (node as Element) : undefined;
  const attribute = node.nodeType === 2 ? (node as Attr) : undefined;
  const typeName = attribute
    ? attribute.ownerElement!.getAttribute(`t-${attribute.name}`)
    : element?.getAttribute("t");
  const text = node.textContent ?? "";
  const untyped = element ? "xs:untyped" : "xs:untypedAtomic";
  const type = typeName ? `xs:${typeName}` : untyped;
  const target = node.nodeType === 7 ? { namespaceURI: "", localName: node.nodeName } : undefined;
  const named: Partial<Element> | undefined = element ?? attribute ?? target;
  const isComplex = type === "xs:anyType";
  const valueType = typeName ? type : "xs:untypedAtomic";
  const result: XPathNode = {
    kind: KINDS[node.nodeType],
    name: named && {
      namespace: named.namespaceURI ?? "",
      localName: named.localName!,
      prefix: named.prefix ?? undefined,
    },
    parent,
    children: [],
    attributes: [],
    text,
    type: named && type,
    typedValue: isComplex ? undefined : [{ type: valueType, text }],
    namespaces: new Map(
      Array.from(element?.attributes ?? [])
        .filter(isDeclaration)
        .map(({ name, value }) => [name.replace(/^xmlns:?/, ""), value]),
    ),
  };
  result.children = Array.from(node.childNodes)
    .filter(() => element !== undefined)
    .map((child) => nodeFrom(child, result));
  result.attributes = Array.from(element?.attributes ?? [])
    .filter((each) => !isDeclaration(each) && !/^t(-|$)/.test(each.name))
    .map((each) => nodeFrom(each, result));
  return result;
};

const treeOf = (xml: string): XPathNode =>
  nodeFrom(new DOMParser().parseFromString(xml, "application/xml").documentElement);

const evaluate = (expression: string, context: Partial<DynamicContext> = {}): boolean | string => {
  const variables = context.variables ?? new Map();
  const names = { namespaceOf: (prefix: string) => PREFIXES[prefix], elementNamespace: "" };
  const compiled = compileXPath(expression, { ...names, variables: [...variables.keys()] });
  if ("error" in compiled) throw new Error(`${expression}: ${compiled.error}`);
  const now = "2020-02-29T23:30:00+02:00";
  const result = evaluateXPath(compiled.expression, { ...names, now, ...context });
  return "error" in result ? "error" : result.holds;
};

const on = (xml: string): { item: XPathNode } => ({ item: treeOf(xml) });

const isTrue = (expressions: string[], context?: Partial<DynamicContext>): void => {
  for (const expression of expressions)
    expect([expression, evaluate(expression, context)]).toEqual([expression, true]);
};
const isFalse = (expressions: string[], context?: Partial<DynamicContext>): void => {
  for (const expression of expressions)
    expect([expression, evaluate(expression, context)]).toEqual([expression, false]);
};
const isError = (expressions: string[], context?: Partial<DynamicContext>): void => {
  for (const expression of expressions)
    expect([expression, evaluate(expression, context)]).toEqual([expression, "error"]);
};

describe("sequences and the effective boolean value", () => {
  it("reads a sequence as a boolean", () => {
    isTrue(["'a'", "1", "true()", "boolean('false')", "0.5", "xs:anyURI('a')"]);
    isFalse(["()", "''", "0", "-0e0", "xs:double('NaN')", "xs:boolean('0')"]);
    isError(["(1, 2)", "('a', 'b')", "current-date()"]);
    isTrue(["(a, 1)", "@b"], on("<r b=''><a/></r>"));
  });

  it("evaluates ranges, if, for, some and every", () => {
    isTrue([
      "count(1 to 3) = 3",
      "empty(3 to 1)",
      "empty(() to 1)",
      "(1 to 3)[2] = 2",
      "if (1 = 1) then true() else exactly-one(())",
      "sum(for $x in (1, 2), $y in (10, 20) return $x * $y) = 90",
      "some $x in (1, 2) satisfies $x = 2",
      "every $x in () satisfies false()",
      "every $x in (1, 2), $y in (3, 4) satisfies $x < $y",
      "string-join(for $x in ('a', 'b') return upper-case($x), '-') = 'A-B'",
    ]);
    isFalse(["some $x in () satisfies true()", "every $x in (1, 2) satisfies $x = 1"]);
    isError(["1 to 1.5", "1 to 100000000"]);
  });

  it("stops at the operand that decides", () => {
    isTrue(["true() or exactly-one(())"]);
    isFalse(["false() and exactly-one(())"]);
    isError(["exactly-one(()) or true()", "true() and exactly-one(())"]);
  });
});

describe("comparisons", () => {
  it("compares an empty sequence", () => {
    isFalse(["() = 1", "() != 1", "() eq 1"]);
    isTrue(["empty(() eq 1)", "empty(1 lt ())", "exists(() = 1)"]);
  });

  it("compares numbers of different types", () => {
    isTrue([
      "1 eq 1.0",
      "1.5 lt 2e0",
      "10 > 9",
      "xs:float('0.1') = 0.1",
      "xs:float('0.1') != 0.1e0",
      "100000000000000000001 > 100000000000000000000",
      "1 ne 2",
      "2 ge 2",
      "2 le 2",
      "xs:double('NaN') ne xs:double('NaN')",
      "xs:double('INF') gt 1",
    ]);
    isFalse(["xs:double('NaN') eq xs:double('NaN')", "xs:double('NaN') lt 1", "3 gt 3"]);
  });

  it("compares strings by code point", () => {
    isTrue([
      "'a' lt 'b'",
      "'a' lt 'aa'",
      "'b' gt 'aa'",
      "'10' lt '9'",
      "'\u{FFFD}' lt '\u{10000}'",
      "xs:anyURI('a') eq 'a'",
      "xs:token('a') eq 'a'",
    ]);
  });

  it("compares the other types", () => {
    isTrue([
      "false() lt true()",
      "xs:boolean('1') eq true()",
      "xs:hexBinary('0a') eq xs:hexBinary('0A')",
      "xs:yearMonthDuration('P1Y') eq xs:yearMonthDuration('P12M')",
      "xs:dayTimeDuration('PT1H') lt xs:dayTimeDuration('P1D')",
      "xs:duration('P1Y') eq xs:yearMonthDuration('P1Y')",
      "xs:gYear('2020') ne xs:gYear('2021')",
      "xs:QName('p:a') ne xs:QName('a')",
    ]);
    isError([
      "1 eq '1'",
      "1 = '1'",
      "xs:float('1') = 'float'",
      "xs:date('2020-01-01') eq '2020-01-01'",
      "xs:gYear('2020') lt xs:gYear('2021')",
      "xs:duration('P1Y') lt xs:duration('P2Y')",
      "xs:hexBinary('0a') lt xs:hexBinary('0b')",
      "(1, 2) eq 1",
    ]);
  });

  it("gives a date without a time zone the implicit one", () => {
    isTrue([
      "xs:dateTime('2020-01-01T12:00:00') eq xs:dateTime('2020-01-01T10:00:00Z')",
      "xs:date('2020-01-02') lt xs:date('2020-01-02Z')",
      "xs:time('24:00:00') eq xs:time('00:00:00')",
    ]);
  });

  it("compares any value of the one with any of the other", () => {
    isTrue(["(1, 2) = (2, 3)", "(1, 2) != (1, 2)", "(1, 5) > 4"]);
    isFalse(["(1, 2) = (3, 4)"]);
  });

  it("gives an untyped value the type of the one next to it", () => {
    const context = on("<r n='10' d='2020-01-01' s='a' b='true' t='anyType'><m>9</m></r>");
    isTrue(
      [
        "@n = 10",
        "@n > 9",
        "@n = 10.0",
        "@n = '10'",
        "@n < m",
        "@d = xs:date('2020-01-01')",
        "@d < current-date()",
        "@b = true()",
        "@s = 'a'",
        "@s eq 'a'",
        "@n eq '10'",
      ],
      context,
    );
    isError(["@n eq 10", "@s = 1", "@s = current-date()", "@n eq 10.5"], context);
  });

  it("compares typed values by their type", () => {
    const typed = on("<r min='9' max='10' t-min='int' t-max='int' d='2020-01-01' t-d='date'/>");
    isTrue(["@min le @max", "@min lt 10", "@d lt current-date()", "@max = (1 to 10)"], typed);
    isError(["@min = '9'", "@d = '2020-01-01'", "starts-with(@max, '1')"], typed);
    isFalse(["@min le @max"], on("<r min='9' max='10'/>"));
  });

  it("compares nodes", () => {
    const context = on("<r c='1'><a/><b/></r>");
    isTrue(["a is a", "a << b", "b >> a", ". << @c", "@c << a", "empty(a is z)"], context);
    isFalse(["a is b", "b << a", "a >> a"], context);
    isError(["a is 1", "* is a"], context);
  });
});

describe("arithmetic", () => {
  it("calculates with decimals without rounding", () => {
    isTrue([
      "0.1 + 0.2 = 0.3",
      "1.1 * 1.1 eq 1.21",
      "1 - 0.9 eq 0.1",
      "99999999999999999999 + 1 eq 100000000000000000000",
      "1 div 4 eq 0.25",
      "-7 idiv 2 eq -3",
      "-7 mod 2 eq -1",
      "5.5 mod 2 eq 1.5",
      "7.5 idiv 2 eq 3",
      "-(-1) eq 1",
      "+1 eq 1",
      "(1 div 1) instance of xs:decimal",
      "(1 + 1) instance of xs:integer",
      "not((1 div 1) instance of xs:integer)",
      "(1 + 1.0) instance of xs:decimal",
    ]);
    isError(["1 div 0", "1 idiv 0", "1 mod 0"]);
  });

  it("calculates with doubles and floats", () => {
    isTrue([
      "0.1e0 + 0.2e0 != 0.3e0",
      "1 div 0e0 = xs:double('INF')",
      "5e0 mod 3 = 2",
      "7e0 idiv 2 eq 3",
      "(xs:float('1') + 1) instance of xs:float",
      "(xs:float('1') + 1e0) instance of xs:double",
      "string(-(0e0)) = '-0'",
      "-1e0 < 0",
    ]);
    isError(["1 idiv 0e0", "1 + 'a'", "-'a'", "true() + 1", "(1, 2) + 1"]);
    isTrue(["empty(() + 1)", "empty(-())"]);
  });

  it("reads an untyped value as a double", () => {
    const context = on("<r n='10' s='a'/>");
    isTrue(["@n + 1 = 11", "(@n * 2) instance of xs:double", "-@n = -10"], context);
    isError(["@s + 1", "-@s"], context);
  });

  it("calculates with dates and durations", () => {
    isTrue([
      "xs:date('2020-01-31') + xs:yearMonthDuration('P1M') eq xs:date('2020-02-29')",
      "xs:yearMonthDuration('P1Y') + xs:date('2020-02-29') eq xs:date('2021-02-28')",
      "xs:date('2020-01-01') - xs:dayTimeDuration('P1D') eq xs:date('2019-12-31')",
      "xs:date('2020-03-01') - xs:date('2020-02-01') eq xs:dayTimeDuration('P29D')",
      "xs:dateTime('2020-01-01T00:00:00Z') - xs:dateTime('2020-01-01T00:00:00+01:00') eq xs:dayTimeDuration('PT1H')",
      "xs:time('23:00:00') + xs:dayTimeDuration('PT2H') eq xs:time('01:00:00')",
      "xs:dayTimeDuration('PT0.1S') + xs:dayTimeDuration('PT0.2S') eq xs:dayTimeDuration('PT0.3S')",
      "xs:dayTimeDuration('PT1H') - xs:dayTimeDuration('PT2H') eq xs:dayTimeDuration('-PT1H')",
      "xs:time('10:00:00.25') - xs:time('09:59:59.5') eq xs:dayTimeDuration('PT0.75S')",
      "string(xs:time('10:00:00.25') + xs:dayTimeDuration('PT0.8S')) = '10:00:01.05'",
      "string(xs:time('00:00:00') - xs:dayTimeDuration('PT0.1S')) = '23:59:59.9'",
      "xs:yearMonthDuration('P1Y') * 1.5 eq xs:yearMonthDuration('P18M')",
      "2 * xs:dayTimeDuration('PT30M') eq xs:dayTimeDuration('PT1H')",
      "xs:dayTimeDuration('PT1H') div 2 eq xs:dayTimeDuration('PT30M')",
      "xs:dayTimeDuration('PT1H') div xs:dayTimeDuration('PT30M') eq 2",
    ]);
    isError([
      "xs:date('2020-01-01') + 1",
      "xs:date('2020-01-01') + xs:date('2020-01-01')",
      "xs:date('2020-01-01') * 2",
      "xs:time('01:00:00') + xs:yearMonthDuration('P1M')",
      "xs:dayTimeDuration('PT1H') + xs:yearMonthDuration('P1M')",
      "xs:dayTimeDuration('PT1H') - 1",
      "xs:dayTimeDuration('PT1H') * xs:dayTimeDuration('PT1H')",
      "xs:dayTimeDuration('PT1H') div 0",
      "xs:dayTimeDuration('PT1H') div xs:dayTimeDuration('PT0S')",
      "-xs:dayTimeDuration('PT1H')",
      "1 - xs:date('2020-01-01')",
    ]);
  });
});

describe("casts", () => {
  it("writes the canonical text of a value", () => {
    isTrue([
      "string(1.50) = '1.5'",
      "string(-0.0) = '0'",
      "string(007) = '7'",
      "string(1e0) = '1'",
      "string(1e7) = '1.0E7'",
      "string(1.5e-7) = '1.5E-7'",
      "string(xs:float('0.1')) = '0.1'",
      "string(xs:float('1000000.06')) = '1.00000006E6'",
      "string(xs:double('-INF')) = '-INF'",
      "string(xs:boolean('1')) = 'true'",
      "string(xs:dateTime('2020-12-31T24:00:00+00:00')) = '2021-01-01T00:00:00Z'",
      "string(xs:dateTime('-0001-01-01T00:00:00.500-05:30')) = '-0001-01-01T00:00:00.5-05:30'",
      "string(xs:date('12020-01-01')) = '12020-01-01'",
      "string(xs:time('10:20:30.120')) = '10:20:30.12'",
      "string(xs:duration('P13MT3661.5S')) = 'P1Y1MT1H1M1.5S'",
      "string(xs:dayTimeDuration('-PT36H')) = '-P1DT12H'",
      "string(xs:dayTimeDuration('PT0S')) = 'PT0S'",
      "string(xs:yearMonthDuration('P0Y')) = 'P0M'",
      "string(xs:hexBinary('0a')) = '0A'",
      "string(xs:base64Binary('AA A=')) = 'AAA='",
    ]);
  });

  it("casts between types", () => {
    isTrue([
      "xs:integer(1.9) eq 1",
      "xs:integer(-1.9) eq -1",
      "xs:integer(1.9e0) eq 1",
      "xs:integer(1e21) eq 1000000000000000000000",
      "xs:decimal(1.5e-7) eq 0.00000015",
      "xs:integer(true()) eq 1",
      "xs:integer(' 5 ') eq 5",
      "xs:double('1e3') eq 1000",
      "xs:float(0.1) eq xs:float('0.1')",
      "xs:boolean(2) eq true()",
      "xs:boolean(xs:double('NaN')) eq false()",
      "xs:date(xs:dateTime('2020-01-02T03:04:05Z')) eq xs:date('2020-01-02Z')",
      "xs:dateTime(xs:date('2020-01-02')) eq xs:dateTime('2020-01-02T00:00:00')",
      "xs:time(xs:dateTime('2020-01-02T03:04:05')) eq xs:time('03:04:05')",
      "xs:gYear(xs:date('2020-01-02')) eq xs:gYear('2020')",
      "xs:gYearMonth(xs:date('2020-01-02')) eq xs:gYearMonth('2020-01')",
      "xs:gMonthDay(xs:date('2020-01-02')) eq xs:gMonthDay('--01-02')",
      "xs:gMonth(xs:date('2020-01-02')) eq xs:gMonth('--01')",
      "xs:gDay(xs:date('2020-01-02')) eq xs:gDay('---02')",
      "xs:yearMonthDuration(xs:duration('P1YT1H')) eq xs:yearMonthDuration('P1Y')",
      "xs:dayTimeDuration(xs:duration('P1YT1H')) eq xs:dayTimeDuration('PT1H')",
      "xs:base64Binary(xs:hexBinary('00ff')) eq xs:base64Binary('AP8=')",
      "xs:hexBinary(xs:base64Binary('AP8=')) eq xs:hexBinary('00FF')",
      "xs:token(' a  b ') eq 'a b'",
      "string(1) eq '1'",
      "xs:untypedAtomic(1) = '1'",
      "empty(xs:date(()))",
      "namespace-uri-from-QName(xs:QName('p:a')) = 'urn:p'",
      "xs:QName(xs:QName('p:a')) eq xs:QName('p:a')",
      "xs:byte(xs:int('5')) instance of xs:byte",
    ]);
    isError([
      "xs:integer('1.5')",
      "xs:byte(128)",
      "xs:date('2020-02-30')",
      "xs:integer(xs:double('INF'))",
      "xs:integer(current-date())",
      "xs:time(current-date())",
      "xs:boolean(current-date())",
      "xs:hexBinary(1)",
      "xs:QName('unknown:a')",
      "xs:QName('1')",
      "xs:QName(xs:untypedAtomic('a'))",
      "() cast as xs:date",
      "(1, 2) cast as xs:string",
    ]);
  });

  it("gives an error for a date or duration that is too large", () => {
    const digits = "9".repeat(400);
    isError([
      `string(xs:date('${digits}-01-01')) = ''`,
      `string(xs:date('99999999999999999999-01-01')) = ''`,
      `xs:date('2020-01-01') + xs:dayTimeDuration('P${digits}D') = current-date()`,
      `xs:date('2020-01-01') + xs:yearMonthDuration('P${digits}Y') = current-date()`,
      `string(xs:dayTimeDuration('P${digits}D')) = ''`,
      `xs:dayTimeDuration('P${digits}D') div xs:dayTimeDuration('P1D') = 1`,
    ]);
  });

  it("says whether a cast gives a value", () => {
    isTrue([
      "'1' castable as xs:integer",
      "() castable as xs:integer?",
      "'p:a' castable as xs:QName",
      "not('a' castable as xs:integer)",
      "not(() castable as xs:integer)",
      "not((1, 2) castable as xs:integer?)",
      "not('unknown:a' castable as xs:QName)",
    ]);
    isError(["exactly-one(()) castable as xs:integer"]);
  });

  it("knows the types of items", () => {
    isTrue([
      "1 instance of xs:decimal",
      "1 instance of xs:anyAtomicType",
      "1 instance of item()",
      "(1, 2) instance of xs:integer+",
      "() instance of empty-sequence()",
      "() instance of xs:integer?",
      "not(1 instance of xs:int)",
      "not(1.0 instance of xs:integer)",
      "not((1, 2) instance of xs:integer)",
      "not(() instance of xs:integer+)",
      "not('a' instance of node())",
    ]);
    isTrue(
      [
        "@d instance of attribute(*, xs:date)",
        "@d instance of attribute(d)",
        "@u instance of attribute(*, xs:untypedAtomic)",
        ". instance of element(*, xs:untyped)",
        ". instance of element(r, xs:anyType)",
        "e instance of element(e, xs:date)",
        "data(e) instance of xs:date",
        "data(@u) instance of xs:untypedAtomic",
        "not(@d instance of xs:date)",
        "not(@d instance of element())",
      ],
      on("<r d='2020-01-01' t-d='date' u='1'><e t='date'>2020-01-01</e></r>"),
    );
  });

  it("only matches a nil element when the type has a question mark", () => {
    const item = { ...treeOf("<r t='date'/>"), isNil: true };
    isTrue([". instance of element(*, xs:date?)", ". instance of element()"], { item });
    isFalse([". instance of element(*, xs:date)"], { item });
  });
});

describe("paths", () => {
  const context = on(
    "<r xmlns:p='urn:p' x='1'><a n='1'><b>one</b><!--c--><b n='2'>two</b></a><a n='3'><b>three</b></a><p:a/><?go on?></r>",
  );

  it("follows the axes", () => {
    isTrue(
      [
        "count(a) = 2",
        "count(*) = 3",
        "count(*:a) = 3",
        "count(p:*) = 1",
        "count(.//b) = 3",
        "count(descendant::*) = 6",
        "count(.//@n) = 3",
        "count(descendant-or-self::node()) = 12",
        "count(a/comment()) = 1",
        "count(processing-instruction(go)) = 1",
        "a[1]/b[1]/text() = 'one'",
        "a[1]/following-sibling::a/@n = 3",
        "a[2]/preceding-sibling::a/@n = 1",
        "count(a[1]/b[1]/following::b) = 2",
        "count(a[2]/b/preceding::b) = 2",
        "count(a[2]/b/ancestor::*) = 2",
        "count(a[2]/b/ancestor-or-self::*) = 3",
        "a/b/../@n = 3",
        "a[1]/self::a is a[1]",
        "count(a[1]/@n/following::b) = 3",
        "empty(a[1]/@n/following-sibling::node())",
        "empty(a[1]/@n/preceding::b)",
        "empty(..)",
        "empty(following::*) and empty(preceding::*)",
        "root(a[2]/b) is .",
        "root() is .",
      ],
      context,
    );
  });

  it("gives nodes once and in document order", () => {
    isTrue(
      [
        "count(a/b/..) = 2",
        "string-join((a[2] | a[1])/b/string(.), ' ') = 'one two three'",
        "string-join(a[2]/b/preceding::b/string(), ' ') = 'one two'",
        "a[2]/b/preceding::b[1] = 'two'",
        "count((a, a)) = 4",
        "count(a | a) = 2",
        "count(a intersect a[1]) = 1",
        "(a except a[1])/@n = 3",
        "deep[1] or a[last()]/@n = 3",
      ],
      context,
    );
  });

  it("applies predicates", () => {
    isTrue(
      [
        "a[2]/@n = 3",
        "a[@n = 3]/b = 'three'",
        "a[b][2]/@n = 3",
        "a[position() = last()]/@n = 3",
        "(.//b)[3] = 'three'",
        "count(.//b[1]) = 2",
        "empty(a[1.5])",
        "count(a['x']) = 2",
      ],
      context,
    );
    isError(["a[(1, 2)]"], context);
  });

  it("gives an error for what has no nodes", () => {
    isError(["/", "/r", "//a", "(1)/a", "a/(b, 1)"], context);
    isError([".", "a", "position()", "last()", "string()", "1[a]"]);
    isError(["@a"], { item: { type: "xs:integer", text: "1" } });
  });

  it("has no value for an element that only contains elements", () => {
    const complex = on("<r t='anyType'><a>1</a></r>");
    isError([". = 1", "data(.)"], complex);
    isTrue(["string(.) = '1'", "string() = '1'", "a = 1"], complex);
  });

  it("knows the position of a context item", () => {
    isTrue(["position() = 1 and last() = 1", "(5, 6)[. = 6] = 6"], context);
  });
});

describe("variables", () => {
  const values = (type: string, ...texts: string[]): Partial<DynamicContext> => ({
    variables: new Map([["value", texts.map((text): AtomicValue => ({ type, text }))]]),
  });

  it("evaluates $value without a context item", () => {
    isTrue(["$value mod 2 = 0", "$value instance of xs:int", "$value < 9"], values("xs:int", "8"));
    isTrue(["count($value) eq count(distinct-values($value))"], values("xs:int", "1", "2"));
    isFalse(["count($value) eq count(distinct-values($value))"], values("xs:int", "1", "01"));
    isTrue(["empty($value)"], values("xs:int"));
    isError(["$value eq 100"], values("xs:string", "100"));
  });
});

describe("functions", () => {
  it("has every function that compiles", () => {
    for (const name of FUNCTIONS.keys()) expect(LIBRARY).toHaveProperty([name]);
  });

  it("has those of strings", () => {
    isTrue([
      "concat('a', 1, (), true()) = 'a1true'",
      "string-join(('a', 'b'), ', ') = 'a, b'",
      "string-join((), ',') = ''",
      "string-length('a\u{10000}') = 2",
      "string-length(()) = 0",
      "normalize-space('  a  b ') = 'a b'",
      "upper-case('aé') = 'AÉ'",
      "lower-case('AB') = 'ab'",
      "starts-with('abc', 'ab') and not(starts-with('abc', 'b'))",
      "ends-with('abc', 'bc') and ends-with('abc', ())",
      "contains('abc', 'b') and not(contains((), 'b'))",
      "substring-before('a=b', '=') = 'a' and substring-before('a', '=') = ''",
      "substring-after('a=b', '=') = 'b' and substring-after('a', '=') = ''",
      "substring-after('a', '') = 'a'",
      "substring('12345', 2, 3) = '234'",
      "substring('12345', 1.5, 2.6) = '234'",
      "substring('12345', 0, 3) = '12'",
      "substring('12345', 4) = '45'",
      "substring('12345', xs:double('NaN')) = ''",
      "string(()) = ''",
    ]);
    isError(["string-length(1)", "concat(('a', 'b'), 'c')", "contains('a', 1)", "upper-case(1)"]);
    isTrue(["string-length() = 3", "normalize-space() = 'a b'"], on("<r>a b</r>"));
  });

  it("matches patterns", () => {
    isTrue([
      "matches('abc', 'b')",
      "not(matches('abc', '^b'))",
      "matches('abc', '^a.c$')",
      "matches('ABC', 'b', 'i')",
      "matches('a\nb', '^b$', 'm')",
      "not(matches('a\nb', '^b$'))",
      "matches('a\nb', 'a.b', 's') and not(matches('a\nb', 'a.b'))",
      "matches('ab', ' a  b ', 'x')",
      "matches('a b', 'a[ ]b', 'x')",
      "matches('aa', '^(a)\\1$')",
      "matches('5', '^\\d$') and matches('a', '^\\i$')",
      "matches('b', '^[a-z-[a]]$')",
      "matches('$', '\\$')",
      "matches((), '^$')",
      "count(tokenize('a, b,c', ',\\s*')) = 3",
      "string-join(tokenize('a1b22c', '(\\d)+'), '|') = 'a|b|c'",
      "tokenize('<a><b>', '<.+?>')[3] = ''",
      "empty(tokenize('', ','))",
    ]);
    isError([
      "matches('a', '(?:a)')",
      "matches('a', '(?=a)')",
      "matches('a', '[')",
      "matches('a', '\\1')",
      "matches('a', '\\q')",
      "matches('a', 'a', 'g')",
      "tokenize('a', 'x*')",
    ]);
  });

  it("has those of numbers", () => {
    isTrue([
      "abs(-1.5) = 1.5 and abs(-2) instance of xs:integer",
      "floor(-1.5) = -2 and floor(1.5e0) = 1",
      "ceiling(-1.5) = -1 and ceiling(1.2) = 2",
      "round(2.5) = 3 and round(-2.5) = -2 and round(2.4999) = 2 and round(2.5e0) = 3",
      "round(1) instance of xs:integer and round(1.1) instance of xs:decimal",
      "empty(round(())) and empty(abs(()))",
      "number('1e1') = 10",
      "string(number('a')) = 'NaN' and string(number(())) = 'NaN'",
      "number(true()) = 1",
      "sum((1, 2.5)) = 3.5 and sum(()) = 0 and sum((), 5) = 5",
      "sum((0.1, 0.2)) = 0.3",
      "sum((xs:dayTimeDuration('PT1H'), xs:dayTimeDuration('PT2H'))) = xs:dayTimeDuration('PT3H')",
      "avg((1, 2)) = 1.5 and empty(avg(()))",
      "min((3, 1, 2)) = 1 and max((3, 1, 2)) = 3 and empty(max(()))",
      "min((1, 2e0)) instance of xs:double",
      "string(max((1, xs:double('NaN'), 3))) = 'NaN'",
      "max(('a', 'b')) = 'b'",
      "min((xs:date('2020-01-02'), xs:date('2020-01-01'))) = xs:date('2020-01-01')",
    ]);
    isError(["sum('a')", "sum((1, current-date()))", "max((1, 'a'))", "min(xs:gDay('---01'))"]);
    isError(["round('1')", "avg(true())"]);
    const context = on("<r><p>1.5</p><p>10</p><q>x</q></r>");
    isTrue(["sum(p) = 11.5", "max(p) = 10", "abs(p[1]) = 1.5", "number(q) != 1"], context);
    isError(["sum(*)"], context);
  });

  it("has those of sequences", () => {
    isTrue([
      "not(false()) and boolean(1)",
      "empty(()) and exists(1) and count((1, 2)) = 2",
      "exactly-one(1) = 1",
      "count(distinct-values((1, 1.0, 1e0, '1', 'a', 'a'))) = 3",
      "count(distinct-values((xs:double('NaN'), xs:double('NaN')))) = 1",
      "count(distinct-values((16777216, 16777217))) = 2",
      "count(distinct-values((xs:date('2020-01-01'), xs:date('2020-01-01+02:00')))) = 1",
      "index-of((1, 'a', 2, 1), 1)[2] = 4",
      "empty(index-of((1, 2), 'a'))",
    ]);
    isError(["exactly-one(())", "exactly-one((1, 2))", "index-of(1, ())"]);
  });

  it("has those of names", () => {
    const context = on("<p:r xmlns:p='urn:p' xmlns='urn:d' n='p:a' m='a'>text</p:r>");
    isTrue(
      [
        "name() = 'p:r' and local-name(.) = 'r' and namespace-uri() = 'urn:p'",
        "name(@n) = 'n' and name(text()) = '' and name(()) = ''",
        "node-name(.) eq xs:QName('p:r') and empty(node-name(text()))",
        "in-scope-prefixes(.) = 'p' and in-scope-prefixes(.) = 'xml'",
        "resolve-QName(@n, .) eq xs:QName('p:a')",
        "namespace-uri-from-QName(resolve-QName(@m, .)) = 'urn:d'",
        "empty(resolve-QName((), .))",
        "empty(namespace-uri-from-QName(()))",
      ],
      context,
    );
    isError(["resolve-QName('q:a', .)", "resolve-QName('a', @n)", "name(1)"], context);
  });

  it("has those of dates", () => {
    isTrue([
      "year-from-date(xs:date('2020-03-04')) = 2020 and month-from-date(xs:date('2020-03-04')) = 3",
      "day-from-date(xs:date('2020-03-04')) = 4",
      "timezone-from-date(xs:date('2020-03-04+01:00')) = xs:dayTimeDuration('PT1H')",
      "empty(timezone-from-date(xs:date('2020-03-04')))",
      "year-from-dateTime(xs:dateTime('-0044-03-15T01:02:03.5Z')) = -44",
      "hours-from-dateTime(xs:dateTime('2020-03-04T01:02:03.5Z')) = 1",
      "minutes-from-dateTime(xs:dateTime('2020-03-04T01:02:03.5Z')) = 2",
      "seconds-from-dateTime(xs:dateTime('2020-03-04T01:02:03.5Z')) = 3.5",
      "hours-from-time(xs:time('10:20:30')) = 10 and seconds-from-time(xs:time('10:20:30')) = 30",
      "string(day-from-date(xs:date('2020-03-04'))) = '4'",
      "empty(year-from-date(()))",
      "current-date() eq xs:date('2020-02-29+02:00')",
      "current-dateTime() eq xs:dateTime('2020-02-29T21:30:00Z')",
      "implicit-timezone() eq xs:dayTimeDuration('PT2H')",
    ]);
    isError(["year-from-date('2020-03-04')", "year-from-date(current-dateTime())"]);
  });

  it("never loads a document", () => {
    isTrue(["empty(doc(()))", "empty(static-base-uri())", "contains(default-collation(), 'code')"]);
    isTrue(["empty(base-uri(.))"], on("<r/>"));
    isError(["doc('x.xml')", "collection('x')"]);
    isTrue(["empty(collection())", "empty(collection(()))"]);
  });
});

it("says what went wrong, and does not hide a bug", () => {
  const context = { now: "2020-01-01T00:00:00Z", namespaceOf: () => undefined };
  const compiled = compileXPath("1 = 'a'", context) as { expression: never };
  expect(evaluateXPath(compiled.expression, context)).toEqual({
    error: expect.stringContaining("xs:string") as string,
  });
  expect(() => evaluateXPath({ kind: "variable", name: "x" }, context)).toThrow(TypeError);
});
