import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import { normalizeSpace } from "@lib/xsd/utils/builtinTypeCheck.js";
import { calculate } from "@lib/xsd/xpath/arithmetic.js";
import { rootOf } from "@lib/xsd/xpath/axes.js";
import {
  NUMERIC_TYPES,
  canCast,
  castTo,
  derivesFrom,
  isNumeric,
  nameOf,
  numberOf,
  textOf,
} from "@lib/xsd/xpath/cast.js";
import { compare, distinct, isEqual } from "@lib/xsd/xpath/compareItems.js";
import {
  AtomicValue,
  DynamicContext,
  Focus,
  Item,
  UNTYPED,
  XPathNode,
  atMostOne,
  atomize,
  booleanValue,
  fail,
  integerValue,
  isNode,
  stringValue,
} from "@lib/xsd/xpath/item.js";
import { matchPattern } from "@lib/xsd/xpath/matchPattern.js";
import { convertMoment, durationText, partsOf, zoneOf } from "@lib/xsd/xpath/moments.js";
import { Rounding, numberText, roundDecimal } from "@lib/xsd/xpath/numbers.js";

/** What a function can see besides its arguments. */
interface Surroundings {
  focus?: Focus;
  context: DynamicContext;
  /** In seconds ahead of UTC. */
  implicitZone: number;
}

type XPathFunction = (args: Item[][], surroundings: Surroundings) => Item[];

export const focusOf = ({ focus }: { focus?: Focus }): Focus =>
  focus ?? fail("There is no context item");

/** XPath 2.0, 2.4.3. */
export const effectiveBoolean = (items: Item[]): boolean => {
  const [first] = items;
  if (!first) return false;
  if (isNode(first)) return true;
  if (items.length > 1) return fail("More than one value is neither true nor false");
  if (isNumeric(first)) return ![0, NaN].includes(numberOf(first));
  const primitive = primitiveOf(first.type);
  if (primitive === "xs:boolean") return textOf(first) === "true";
  return [UNTYPED, "xs:string", "xs:anyURI"].includes(primitive)
    ? first.text !== ""
    : fail(`An ${first.type} is neither true nor false`);
};

/** An argument for a parameter of a type: only a value without a type is cast (XPath 2.0, 3.1.5). */
const convertTo = (value: AtomicValue, type: string): AtomicValue => {
  if (value.type === UNTYPED) return castTo(value, type);
  if (type === "xs:string" && value.type === "xs:anyURI") return stringValue(value.text);
  return derivesFrom(value.type, type)
    ? value
    : fail(`Expected an ${type}, but found an ${value.type}`);
};

const valueFrom = (items: Item[], type: string): AtomicValue | undefined => {
  const value = atMostOne(atomize(items));
  return value && convertTo(value, type);
};

/** A parameter that is a string, with nothing for an empty one. */
const textFrom = (items: Item[]): string => valueFrom(items, "xs:string")?.text ?? "";

/** A parameter of any numeric type. */
const numberFrom = (items: Item[]): AtomicValue | undefined => {
  const value = atMostOne(atomize(items));
  return value && (isNumeric(value) ? value : convertTo(value, "xs:double"));
};

const nodeFrom = (items: Item[]): XPathNode | undefined => {
  const item = atMostOne(items);
  return !item || isNode(item) ? item : fail(`Expected a node, but found an ${item.type}`);
};

const elementFrom = (items: Item[]): XPathNode => {
  const node = nodeFrom(items);
  return node?.kind === "element" ? node : fail("Expected an element");
};

/** The first argument, or the context item without one. */
const orContext = ([given]: Item[][], surroundings: Surroundings): Item[] =>
  given ?? [focusOf(surroundings).item];

const textOfItem = (items: Item[]): string => {
  const item = atMostOne(items);
  if (!item) return "";
  return isNode(item) ? item.text : textOf(item);
};

const doubleValue = (value: number): AtomicValue => ({
  type: "xs:double",
  text: numberText(value),
});

const toDouble = (items: Item[]): AtomicValue => {
  const value = atMostOne(atomize(items));
  // Functions and Operators, 14.4: what is not a number is NaN, and not an error
  const isReadable = value && canCast(value, "xs:double");
  return isReadable ? castTo(value, "xs:double") : doubleValue(NaN);
};

const nodeName = ({ name }: XPathNode): string =>
  name ? `${name.prefix ? `${name.prefix}:` : ""}${name.localName}` : "";

/** A function of the text of its first argument, or of the context item. */
const ofText =
  (calculateFrom: (text: string) => AtomicValue): XPathFunction =>
  (args, surroundings) => [
    calculateFrom(args[0] ? textFrom(args[0]) : textOfItem(orContext(args, surroundings))),
  ];

const ofTwoTexts =
  (calculateFrom: (text: string, other: string) => AtomicValue): XPathFunction =>
  ([first, second]) => [calculateFrom(textFrom(first), textFrom(second))];

/** A function of a node, or of the context item. */
const ofNode =
  (calculateFrom: (node: XPathNode) => AtomicValue, whenEmpty: AtomicValue): XPathFunction =>
  (args, surroundings) => {
    const node = nodeFrom(orContext(args, surroundings));
    return [node ? calculateFrom(node) : whenEmpty];
  };

const STRINGS: Record<string, XPathFunction> = {
  string: (args, surroundings) => [stringValue(textOfItem(orContext(args, surroundings)))],
  concat: (args) => [stringValue(args.map((items) => textOfItem(atomize(items))).join(""))],
  "string-join": ([items, separator]) => {
    const texts = atomize(items).map((value) => convertTo(value, "xs:string").text);
    return [stringValue(texts.join(textFrom(separator)))];
  },
  "string-length": ofText((text) => integerValue(Array.from(text).length)),
  "normalize-space": ofText((text) => stringValue(normalizeSpace(text, "collapse"))),
  "upper-case": ofText((text) => stringValue(text.toUpperCase())),
  "lower-case": ofText((text) => stringValue(text.toLowerCase())),
  "starts-with": ofTwoTexts((text, part) => booleanValue(text.startsWith(part))),
  "ends-with": ofTwoTexts((text, part) => booleanValue(text.endsWith(part))),
  contains: ofTwoTexts((text, part) => booleanValue(text.includes(part))),
  "substring-before": ofTwoTexts((text, part) =>
    stringValue(text.slice(0, Math.max(text.indexOf(part), 0))),
  ),
  "substring-after": ofTwoTexts((text, part) =>
    stringValue(text.includes(part) ? text.slice(text.indexOf(part) + part.length) : ""),
  ),
  substring: ([items, start, length]) => {
    const [first, count] = [start, length ?? [doubleValue(Infinity)]].map((argument) =>
      numberOf(numberFrom(argument) ?? fail("Expected a number, but found nothing")),
    );
    const from = Math.round(first);
    const isInside = (_: string, i: number) => i + 1 >= from && i + 1 < from + Math.round(count);
    return [stringValue(Array.from(textFrom(items)).filter(isInside).join(""))];
  },
  matches: ([items, pattern, flags = []]) => [
    booleanValue(matchPattern(textFrom(pattern), textFrom(flags)).test(textFrom(items))),
  ],
  tokenize: ([items, pattern, flags = []]) => {
    const text = textFrom(items);
    const separator = matchPattern(textFrom(pattern), textFrom(flags));
    if (separator.test("")) fail("The pattern of tokenize() matches an empty text");
    if (!text) return [];
    const parts = [];
    let start = 0;
    for (const match of text.matchAll(separator)) {
      parts.push(text.slice(start, match.index));
      start = match.index + match[0].length;
    }
    return [...parts, text.slice(start)].map(stringValue);
  },
};

const ROUND_NUMBERS: Record<Rounding, (value: number) => number> = {
  floor: Math.floor,
  ceiling: Math.ceil,
  round: Math.round,
};

const rounded =
  (rounding: Rounding): XPathFunction =>
  ([items]) => {
    const value = numberFrom(items);
    if (!value) return [];
    const { type, text } = value;
    const isDecimal = primitiveOf(type) === "xs:decimal";
    const result = isDecimal
      ? roundDecimal(rounding, text)
      : numberText(ROUND_NUMBERS[rounding](numberOf(value)));
    return [{ type: numberTypeOf(value), text: result }];
  };

/** The type of a number that is calculated from another one. */
const numberTypeOf = ({ type }: AtomicValue): string =>
  derivesFrom(type, "xs:integer") ? "xs:integer" : primitiveOf(type);

/** The values of an aggregate. Those without a type are numbers. */
const aggregated = (items: Item[]): AtomicValue[] =>
  atomize(items).map((value) => (value.type === UNTYPED ? castTo(value, "xs:double") : value));

const sumOf = (values: AtomicValue[], implicitZone: number): AtomicValue => {
  const isSummable = ({ type }: AtomicValue): boolean => primitiveOf(type) === "xs:duration";
  const wrong = values.find((value) => !isNumeric(value) && !isSummable(value));
  if (wrong) fail(`An ${wrong.type} cannot be added up`);
  return values.reduce((sum, value) => calculate("+", sum, value, implicitZone));
};

/** `min` and `max`. NaN is the result when it is among the numbers (Functions and Operators, 15.4.3). */
const extreme =
  (comparison: "lt" | "gt"): XPathFunction =>
  ([items], { implicitZone }) => {
    const values = aggregated(items);
    if (values.length === 0) return [];
    const best = values.reduce((found, value) => {
      if (isNumeric(found) && Number.isNaN(numberOf(found))) return found;
      const isNaNValue = isNumeric(value) && Number.isNaN(numberOf(value));
      return compare(comparison, value, found, implicitZone) || isNaNValue ? value : found;
    });
    // On its own, a value has nothing that shows whether its type has an order
    compare(comparison, best, best, implicitZone);
    const widest = Math.max(
      ...new Set(values.map(({ type }) => NUMERIC_TYPES.indexOf(primitiveOf(type)))),
    );
    return [widest > 0 ? castTo(best, NUMERIC_TYPES[widest]) : best];
  };

const NUMBERS: Record<string, XPathFunction> = {
  number: (args, surroundings) => [toDouble(orContext(args, surroundings))],
  abs: ([items]) => {
    const value = numberFrom(items);
    return value ? [{ type: numberTypeOf(value), text: value.text.replace(/^[+-]/, "") }] : [];
  },
  floor: rounded("floor"),
  ceiling: rounded("ceiling"),
  round: rounded("round"),
  sum: ([items, zero = [integerValue(0)]], { implicitZone }) => {
    const values = aggregated(items);
    return values.length > 0 ? [sumOf(values, implicitZone)] : atomize(zero);
  },
  avg: ([items], { implicitZone }) => {
    const values = aggregated(items);
    if (values.length === 0) return [];
    const count = integerValue(values.length);
    return [calculate("div", sumOf(values, implicitZone), count, implicitZone)];
  },
  min: extreme("lt"),
  max: extreme("gt"),
};

const SEQUENCES: Record<string, XPathFunction> = {
  true: () => [booleanValue(true)],
  false: () => [booleanValue(false)],
  not: ([items]) => [booleanValue(!effectiveBoolean(items))],
  boolean: ([items]) => [booleanValue(effectiveBoolean(items))],
  data: ([items]) => atomize(items),
  empty: ([items]) => [booleanValue(items.length === 0)],
  exists: ([items]) => [booleanValue(items.length > 0)],
  count: ([items]) => [integerValue(items.length)],
  "exactly-one": ([items]) =>
    items.length === 1 ? items : fail(`Expected exactly one item, but found ${items.length}`),
  "distinct-values": ([items], { implicitZone }) => distinct(atomize(items), implicitZone),
  "index-of": ([items, searched], { implicitZone }) => {
    const value = atMostOne(atomize(searched)) ?? fail("index-of() has nothing to look for");
    return atomize(items).flatMap((found, i) =>
      isEqual(found, value, implicitZone) ? [integerValue(i + 1)] : [],
    );
  },
  position: (_, surroundings) => [integerValue(focusOf(surroundings).position)],
  last: (_, surroundings) => [integerValue(focusOf(surroundings).size)],
};

const uriValue = (text: string): AtomicValue => ({ type: "xs:anyURI", text });

const NAMES: Record<string, XPathFunction> = {
  name: ofNode((node) => stringValue(nodeName(node)), stringValue("")),
  "local-name": ofNode(({ name }) => stringValue(name?.localName ?? ""), stringValue("")),
  "namespace-uri": ofNode(({ name }) => uriValue(name?.namespace ?? ""), uriValue("")),
  "node-name": ([items]) => {
    const node = nodeFrom(items);
    if (!node?.name) return [];
    return [{ type: "xs:QName", text: nodeName(node), namespace: node.name.namespace }];
  },
  "in-scope-prefixes": ([items]) =>
    [...new Set([...(elementFrom(items).namespaces?.keys() ?? []), "xml"])].map(stringValue),
  "resolve-QName": ([items, element]) => {
    const name = valueFrom(items, "xs:string");
    const { namespaces } = elementFrom(element);
    return name ? [nameOf(name.text, (prefix) => namespaces?.get(prefix))] : [];
  },
  "namespace-uri-from-QName": ([items]) => {
    const name = atMostOne(atomize(items));
    return name ? [uriValue(convertTo(name, "xs:QName").namespace ?? "")] : [];
  },
};

/** checkr does not know where a document or a schema comes from, and never loads one. The default collection is empty. */
const DOCUMENTS: Record<string, XPathFunction> = {
  root: (args, surroundings) => {
    const node = nodeFrom(orContext(args, surroundings));
    return node ? [rootOf(node)] : [];
  },
  "base-uri": (args, surroundings) => {
    nodeFrom(orContext(args, surroundings));
    return [];
  },
  "static-base-uri": () => [],
  doc: ([uri]) => (uri.length === 0 ? [] : fail("checkr does not load the document of doc()")),
  collection: ([uri]) => (uri?.length ? fail("checkr has no documents for collection()") : []),
  "default-collation": () => [
    stringValue("http://www.w3.org/2005/xpath-functions/collation/codepoint"),
  ],
};

const zoneDuration = (zone: number): AtomicValue => {
  const type = "xs:dayTimeDuration";
  return { type, text: durationText({ months: 0, seconds: zone }, type) };
};

const momentPart =
  (type: string, read: (text: string) => AtomicValue[]): XPathFunction =>
  ([items]) => {
    const value = valueFrom(items, type);
    return value ? read(value.text) : [];
  };

const PARTS = ["year", "month", "day", "hours", "minutes", "seconds"] as const;

/** `year-from-date` and the like. The compiler only lets through those of `FUNCTIONS`. */
const partFunctions = (localName: string): [string, XPathFunction][] => {
  const type = `xs:${localName}`;
  const readZone = (text: string): AtomicValue[] => {
    const zone = zoneOf(text);
    return zone === undefined ? [] : [zoneDuration(zone)];
  };
  return [
    [`timezone-from-${localName}`, momentPart(type, readZone)],
    ...PARTS.map((part): [string, XPathFunction] => [
      `${part}-from-${localName}`,
      momentPart(type, (text) => [
        {
          type: part === "seconds" ? "xs:decimal" : "xs:integer",
          text: partsOf(text, type)[part],
        },
      ]),
    ]),
  ];
};

const MOMENTS: Record<string, XPathFunction> = {
  "current-dateTime": (_, { context }) => [{ type: "xs:dateTime", text: context.now }],
  "current-date": (_, { context }) => [
    { type: "xs:date", text: convertMoment(context.now, "xs:dateTime", "xs:date") },
  ],
  "implicit-timezone": (_, { implicitZone }) => [zoneDuration(implicitZone)],
  ...Object.fromEntries(["date", "dateTime", "time"].flatMap(partFunctions)),
};

/** What each function of `FUNCTIONS` does. */
export const LIBRARY: Record<string, XPathFunction> = {
  ...STRINGS,
  ...NUMBERS,
  ...SEQUENCES,
  ...NAMES,
  ...DOCUMENTS,
  ...MOMENTS,
};
