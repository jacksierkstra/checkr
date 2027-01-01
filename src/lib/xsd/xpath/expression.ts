/** A name after its prefix is resolved. In a name test, a part that is absent accepts anything. */
export interface NamePattern {
  /** Empty for no namespace. */
  namespace?: string;
  localName?: string;
}

/** What a step selects, or what `instance of` asks of a node. */
export interface NodeTest {
  kind: "node" | "text" | "comment" | "processing-instruction" | "element" | "attribute";
  /** For a processing instruction, its target is the local name. */
  name?: NamePattern;
  /** A built-in type: `xs:` and its local name. */
  type?: string;
  /** From `element(a, xs:date?)`: an element that is nil matches too. */
  nillable?: boolean;
}

export type ItemTest = NodeTest | { kind: "item" } | { kind: "atomic"; type: string };

/** [50] SequenceType. */
export interface SequenceType {
  /** Absent for `empty-sequence()`. */
  item?: ItemTest;
  occurrence: "one" | "?" | "*" | "+";
}

export type Axis =
  | "child"
  | "descendant"
  | "attribute"
  | "self"
  | "descendant-or-self"
  | "following-sibling"
  | "following"
  | "parent"
  | "ancestor"
  | "preceding-sibling"
  | "preceding"
  | "ancestor-or-self";

export type BinaryOperator =
  | "or"
  | "and"
  | ("=" | "!=" | "<" | "<=" | ">" | ">=")
  | ("eq" | "ne" | "lt" | "le" | "gt" | "ge")
  | ("is" | "<<" | ">>")
  | "to"
  | ("+" | "-" | "*" | "div" | "idiv" | "mod")
  | ("union" | "intersect" | "except");

/** What a `for`, `some` or `every` does with the values of its body. */
export type Binder = "for" | "some" | "every";

/**
 * A checked XPath 2.0 expression. Every prefix, function, variable and type in it is known.
 * Names of types start with `xs:`, whatever prefix the schema uses.
 */
export type Expression =
  /** `value` is as written for a number, and without quotes for a string. */
  | {
      kind: "literal";
      type: "xs:string" | "xs:integer" | "xs:decimal" | "xs:double";
      value: string;
    }
  | { kind: "variable"; name: string }
  /** The context item, `.`. */
  | { kind: "context" }
  /** The root of the tree of the context node, `/`. */
  | { kind: "root" }
  | { kind: "sequence"; items: Expression[] }
  | { kind: "binary"; operator: BinaryOperator; left: Expression; right: Expression }
  | { kind: "unary"; operator: "+" | "-"; operand: Expression }
  /** `xs:date(a)` is a cast too: it means `a cast as xs:date?`. */
  | { kind: "cast" | "castable"; operand: Expression; type: string; optional: boolean }
  | { kind: "instance"; operand: Expression; type: SequenceType }
  | { kind: "if"; condition: Expression; whenTrue: Expression; whenFalse: Expression }
  /** With more than one variable, the body is the same kind of expression for the next one. */
  | { kind: "binding"; binder: Binder; variable: string; source: Expression; body: Expression }
  /** A function of `FUNCTIONS`. */
  | { kind: "call"; name: string; args: Expression[] }
  /** `left/right`. `a//b` is `a/descendant-or-self::node()/b`. */
  | { kind: "path"; left: Expression; right: Expression }
  | { kind: "step"; axis: Axis; test: NodeTest; predicates: Expression[] }
  | { kind: "filter"; base: Expression; predicates: Expression[] };
