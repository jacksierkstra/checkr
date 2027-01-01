import { XPathError } from "@lib/xsd/xpath/error.js";
import { NodeTest } from "@lib/xsd/xpath/expression.js";
import { StaticContext } from "@lib/xsd/xpath/names.js";

export const UNTYPED = "xs:untypedAtomic";

/** A value of a built-in atomic type. */
export interface AtomicValue {
  /** The nearest built-in type, or `xs:untypedAtomic` for a value without a type. */
  type: string;
  /** As written, with its whitespace normalised by the type. */
  text: string;
  /** Of an xs:QName or xs:NOTATION; empty for none. */
  namespace?: string;
}

/**
 * What the engine sees of a node. The same node is always the same object, and an element is the root of its tree
 * when it has no parent.
 */
export interface XPathNode {
  kind: Exclude<NodeTest["kind"], "node">;
  /** For a processing instruction, its target is the local name. Absent for text and comments. */
  name?: { namespace: string; localName: string; prefix?: string };
  parent?: XPathNode;
  children: XPathNode[];
  /** With absent attributes that have a default, and without namespace declarations. */
  attributes: XPathNode[];
  /** The text of an attribute, or all text in an element. */
  text: string;
  /** Undefined for an element that has a type with only elements in it. */
  typedValue: AtomicValue[] | undefined;
  /** Of an element or attribute: the nearest built-in type, or `xs:untyped` or `xs:untypedAtomic`. */
  type?: string;
  isNil?: boolean;
  /** The namespaces in scope of an element, by prefix. The default one has an empty prefix. */
  namespaces?: Map<string, string>;
}

export type Item = AtomicValue | XPathNode;

/** What an expression is evaluated with. The prefixes are those that it was compiled with. */
export interface DynamicContext extends Pick<StaticContext, "namespaceOf" | "elementNamespace"> {
  /** The context item, `.`; absent when it has no value. */
  item?: Item;
  /** By the names of `StaticContext.variables`. */
  variables?: Map<string, Item[]>;
  /** The current moment as an xs:dateTime with a time zone, which is also the implicit one. The same for a whole validation. */
  now: string;
}

/** An item with its place among the ones that are evaluated with it. */
export interface Focus {
  item: Item;
  position: number;
  size: number;
}

export const fail = (reason: string): never => {
  throw new XPathError(reason);
};

export const isNode = (item: Item): item is XPathNode => "kind" in item;

export const stringValue = (text: string): AtomicValue => ({ type: "xs:string", text });
export const booleanValue = (value: boolean): AtomicValue => ({
  type: "xs:boolean",
  text: String(value),
});
export const integerValue = (value: number): AtomicValue => ({
  type: "xs:integer",
  text: String(value),
});

/** The values of a sequence, in which a node stands for its typed value (XPath 2.0, 2.4.2). */
export const atomize = (items: Item[]): AtomicValue[] =>
  items.flatMap((item) =>
    isNode(item)
      ? (item.typedValue ??
        fail(`The element ${item.name?.localName} has no value, because it only contains elements`))
      : item,
  );

/** The only item of a sequence, or nothing when it is empty. */
export const atMostOne = <T>(items: T[]): T | undefined =>
  items.length > 1 ? fail(`Expected one item at most, but found ${items.length}`) : items[0];
