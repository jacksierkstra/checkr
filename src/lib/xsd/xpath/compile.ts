import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { XPathStaticError } from "@lib/xsd/xpath/error.js";
import {
  Axis,
  Binder,
  BinaryOperator,
  Expression,
  ItemTest,
  NodeTest,
  SequenceType,
} from "@lib/xsd/xpath/expression.js";
import { ArgumentCounts, FUNCTIONS } from "@lib/xsd/xpath/functions.js";
import { FUNCTION_NAMESPACE, Names, StaticContext } from "@lib/xsd/xpath/names.js";
import { TokenReader, isNumber } from "@lib/xsd/xpath/tokens.js";

/** From the operators that bind least to those that bind most. */
const PRECEDENCE: { operators: (BinaryOperator | "|")[]; once?: boolean }[] = [
  // [8] OrExpr, [9] AndExpr
  { operators: ["or"] },
  { operators: ["and"] },
  // [10] ComparisonExpr: `a = b = c` is an error
  {
    operators: [
      ...(["=", "!=", "<", "<=", ">", ">="] as const),
      ...(["eq", "ne", "lt", "le", "gt", "ge"] as const),
      ...(["is", "<<", ">>"] as const),
    ],
    once: true,
  },
  // [11] RangeExpr, [12] AdditiveExpr, [13] MultiplicativeExpr
  { operators: ["to"], once: true },
  { operators: ["+", "-"] },
  { operators: ["*", "div", "idiv", "mod"] },
  // [14] UnionExpr, [15] IntersectExceptExpr
  { operators: ["union", "|"] },
  { operators: ["intersect", "except"] },
];

const AXES = new Set<string>([
  "child",
  "descendant",
  "attribute",
  "self",
  "descendant-or-self",
  "following-sibling",
  "following",
  "parent",
  "ancestor",
  "preceding-sibling",
  "preceding",
  "ancestor-or-self",
] satisfies Axis[]);

const isAxis = (name: string): name is Axis => AXES.has(name);

const NODE_KINDS = new Set<string>([
  "node",
  "text",
  "comment",
  "processing-instruction",
  "element",
  "attribute",
] satisfies NodeTest["kind"][]);

const isNodeKind = (name: string): name is NodeTest["kind"] => NODE_KINDS.has(name);

const UNSUPPORTED_KINDS = ["document-node", "schema-element", "schema-attribute"];

const DESCENDANTS: Expression = {
  kind: "step",
  axis: "descendant-or-self",
  test: { kind: "node" },
  predicates: [],
};

const unsupported = (what: string): never => {
  throw new XPathStaticError(`checkr does not support ${what} in an XPath expression.`);
};

/** `"a""b"` stands for `a"b`. */
const unquote = (text: string): string => text.slice(1, -1).replaceAll(text[0].repeat(2), text[0]);

/** Recursive descent over the grammar of XPath 2.0, A.1. The numbers are those of its productions. */
class Parser {
  private readonly tokens: TokenReader;
  private readonly names: Names;
  /** The variables that can be used at the place that the parser has reached. */
  private readonly scope: string[];

  constructor(expression: string, context: StaticContext) {
    this.tokens = new TokenReader(expression);
    this.names = new Names(context);
    this.scope = [...(context.variables ?? [])];
  }

  /** [1] XPath */
  parse(): Expression {
    const expression = this.expression();
    if (this.tokens.peek().type !== "end") this.tokens.fail("an operator or the end");
    return expression;
  }

  /** [2] Expr */
  private expression(): Expression {
    const items = this.listOfSingles();
    return items.length === 1 ? items[0] : { kind: "sequence", items };
  }

  private listOfSingles(): Expression[] {
    const items = [this.single()];
    while (this.tokens.accept(",")) items.push(this.single());
    return items;
  }

  /** [3] ExprSingle */
  private single(): Expression {
    if (this.tokens.accept("if", "(")) return this.conditional();
    for (const binder of ["for", "some", "every"] as const) {
      if (!this.tokens.is(binder, "$")) continue;
      this.tokens.next();
      return this.binding(binder);
    }
    return this.binary(0);
  }

  /** [7] IfExpr, after `if (` */
  private conditional(): Expression {
    const condition = this.expression();
    this.tokens.expect(")");
    this.tokens.expect("then");
    const whenTrue = this.single();
    this.tokens.expect("else");
    return { kind: "if", condition, whenTrue, whenFalse: this.single() };
  }

  /** [4] ForExpr and [6] QuantifiedExpr, from a `$` */
  private binding(binder: Binder): Expression {
    this.tokens.expect("$");
    const variable = this.names.variable(this.tokens.name("the name of a variable"));
    this.tokens.expect("in");
    const source = this.single();
    this.scope.push(variable);
    const body = this.tokens.accept(",") ? this.binding(binder) : this.bindingBody(binder);
    this.scope.pop();
    return { kind: "binding", binder, variable, source, body };
  }

  private bindingBody(binder: Binder): Expression {
    this.tokens.expect(binder === "for" ? "return" : "satisfies");
    return this.single();
  }

  /** [8] OrExpr to [15] IntersectExceptExpr */
  private binary(level: number): Expression {
    if (level === PRECEDENCE.length) return this.instanceOf();
    const { operators, once } = PRECEDENCE[level];
    let left = this.binary(level + 1);
    for (;;) {
      const found = operators.find((operator) => this.tokens.accept(operator));
      if (!found) return left;
      const operator = found === "|" ? "union" : found;
      left = { kind: "binary", operator, left, right: this.binary(level + 1) };
      if (once) return left;
    }
  }

  /** [16] InstanceofExpr to [19] CastExpr */
  private instanceOf(): Expression {
    let operand = this.unary();
    for (const kind of ["cast", "castable"] as const) {
      if (!this.tokens.accept(kind, "as")) continue;
      // [49] SingleType
      const type = this.names.type(this.tokens.name("the name of a type"), "cast");
      operand = { kind, operand, type, optional: this.tokens.accept("?") };
    }
    if (this.tokens.is("treat", "as")) return unsupported("treat as");
    if (!this.tokens.accept("instance", "of")) return operand;
    return { kind: "instance", operand, type: this.sequenceType() };
  }

  /** [20] UnaryExpr */
  private unary(): Expression {
    for (const operator of ["+", "-"] as const)
      if (this.tokens.accept(operator)) return { kind: "unary", operator, operand: this.unary() };
    return this.path();
  }

  /** [25] PathExpr and [26] RelativePathExpr */
  private path(): Expression {
    let left: Expression;
    if (this.tokens.accept("//")) left = this.descendantsOf({ kind: "root" });
    else if (!this.tokens.accept("/")) left = this.step();
    else if (this.startsStep()) left = { kind: "path", left: { kind: "root" }, right: this.step() };
    else return { kind: "root" };
    for (;;) {
      if (this.tokens.accept("//")) left = this.descendantsOf(left);
      else if (this.tokens.accept("/")) left = { kind: "path", left, right: this.step() };
      else return left;
    }
  }

  /** What `//` and the step after it select. */
  private descendantsOf(left: Expression): Expression {
    const descendants: Expression = { kind: "path", left, right: DESCENDANTS };
    return { kind: "path", left: descendants, right: this.step() };
  }

  /** A `/` is only an expression of its own when no step can follow: `/ * 5` is an error. */
  private startsStep(): boolean {
    const { type, text } = this.tokens.peek();
    return type === "symbol" ? ["*", "(", ".", "..", "@", "$"].includes(text) : type !== "end";
  }

  /** [27] StepExpr */
  private step(): Expression {
    const axisStep = this.axisStep();
    if (axisStep) return { kind: "step", ...axisStep, predicates: this.predicates() };
    const base = this.primary();
    const predicates = this.predicates();
    return predicates.length > 0 ? { kind: "filter", base, predicates } : base;
  }

  /** [28] AxisStep without its predicates, or nothing when something else is next */
  private axisStep(): { axis: Axis; test: NodeTest } | undefined {
    if (this.tokens.accept("..")) return { axis: "parent", test: { kind: "node" } };
    if (this.tokens.accept("@")) return { axis: "attribute", test: this.nodeTest("attribute") };
    const { type, text } = this.tokens.peek();
    if (type === "name" && this.tokens.accept(text, "::")) {
      if (text === "namespace") return unsupported("the axis namespace");
      if (!isAxis(text)) throw new XPathStaticError(`The axis ${text} is not known.`);
      return { axis: text, test: this.nodeTest(text) };
    }
    if (!this.startsNodeTest()) return undefined;
    // [31] AbbrevForwardStep
    const axis = this.tokens.is("attribute", "(") ? "attribute" : "child";
    return { axis, test: this.nodeTest(axis) };
  }

  private startsNodeTest(): boolean {
    const { type, text } = this.tokens.peek();
    if (type !== "name") return type === "wildcard" || this.tokens.is("*");
    return !this.tokens.is(text, "(") || isNodeKind(text) || UNSUPPORTED_KINDS.includes(text);
  }

  /** [35] NodeTest */
  private nodeTest(axis: Axis): NodeTest {
    const kindTest = this.kindTest();
    if (kindTest) return kindTest;
    // [36] NameTest: of attributes on their own axis, and of elements on every other
    const kind = axis === "attribute" ? "attribute" : "element";
    return { kind, name: this.nameTest(kind) };
  }

  private nameTest(kind: "attribute" | "element"): NodeTest["name"] {
    if (!["name", "wildcard"].includes(this.tokens.peek().type) && !this.tokens.is("*"))
      this.tokens.fail("a name or node test");
    const name = this.tokens.next().text;
    return kind === "element" ? this.names.element(name) : this.names.resolve(name);
  }

  /** [54] KindTest, or nothing when something else is next */
  private kindTest(): NodeTest | undefined {
    const { text: kind } = this.tokens.peek();
    if (!this.tokens.is(kind, "(")) return undefined;
    if (UNSUPPORTED_KINDS.includes(kind)) return unsupported(`${kind}()`);
    if (!isNodeKind(kind)) return undefined;
    this.tokens.accept(kind, "(");
    const test = { kind, ...this.kindTestArguments(kind) };
    this.tokens.expect(")");
    return test;
  }

  private kindTestArguments(kind: NodeTest["kind"]): Omit<NodeTest, "kind"> {
    if (this.tokens.is(")")) return {};
    if (kind === "processing-instruction") return { name: { localName: this.target() } };
    if (kind !== "element" && kind !== "attribute") return {};
    // [60] AttributeTest and [64] ElementTest: `p:*` is not allowed here
    if (this.tokens.peek().type === "wildcard") this.tokens.fail("a name or *");
    const name = this.nameTest(kind);
    if (!this.tokens.accept(",")) return { name };
    const type = this.names.type(this.tokens.name("the name of a type"), "node");
    return { name, type, nillable: kind === "element" && this.tokens.accept("?") };
  }

  /** From [59] PITest */
  private target(): string {
    const { type, text } = this.tokens.peek();
    if (type !== "string" && (type !== "name" || text.includes(":")))
      this.tokens.fail("the target of a processing instruction");
    this.tokens.next();
    return type === "string" ? unquote(text).trim() : text;
  }

  /** [39] PredicateList */
  private predicates(): Expression[] {
    const predicates: Expression[] = [];
    while (this.tokens.accept("[")) {
      predicates.push(this.expression());
      this.tokens.expect("]");
    }
    return predicates;
  }

  /** [41] PrimaryExpr */
  private primary(): Expression {
    const token = this.tokens.peek();
    // [42] Literal
    if (token.type === "string" || isNumber(token)) this.tokens.next();
    if (token.type === "string")
      return { kind: "literal", type: "xs:string", value: unquote(token.text) };
    if (isNumber(token)) return { kind: "literal", type: `xs:${token.type}`, value: token.text };
    if (this.tokens.accept("$")) return this.variable();
    if (this.tokens.accept(".")) return { kind: "context" };
    // [46] ParenthesizedExpr
    if (this.tokens.accept("(")) {
      if (this.tokens.accept(")")) return { kind: "sequence", items: [] };
      const expression = this.expression();
      this.tokens.expect(")");
      return expression;
    }
    return token.type === "name" ? this.call() : this.tokens.fail("an expression");
  }

  /** [44] VarRef, after its `$` */
  private variable(): Expression {
    const written = this.tokens.name("the name of a variable");
    const name = this.names.variable(written);
    if (!this.scope.includes(name))
      throw new XPathStaticError(`The variable $${written} is not known.`);
    return { kind: "variable", name };
  }

  /** [48] FunctionCall */
  private call(): Expression {
    const written = this.tokens.name("the name of a function");
    const { namespace, localName } = this.names.resolve(written, FUNCTION_NAMESPACE);
    if (namespace === XSD_NAMESPACE) {
      const type = this.names.type(written, "cast");
      const [operand] = this.args(written, { least: 1, greatest: 1 });
      return { kind: "cast", operand, type, optional: true };
    }
    const counts = namespace === FUNCTION_NAMESPACE ? FUNCTIONS.get(localName!) : undefined;
    if (counts) return { kind: "call", name: localName!, args: this.args(written, counts) };
    throw new XPathStaticError(
      `The function ${written}() is not known, or checkr does not support it.`,
    );
  }

  private args(name: string, { least, greatest }: ArgumentCounts): Expression[] {
    this.tokens.expect("(");
    const args = this.tokens.is(")") ? [] : this.listOfSingles();
    this.tokens.expect(")");
    if (args.length >= least && args.length <= greatest) return args;
    throw new XPathStaticError(
      `checkr does not support ${name}() with this number of arguments: ${args.length}.`,
    );
  }

  /** [50] SequenceType */
  private sequenceType(): SequenceType {
    if (this.tokens.accept("empty-sequence", "(")) {
      this.tokens.expect(")");
      return { occurrence: "one" };
    }
    const item = this.itemType();
    const occurrence = (["?", "*", "+"] as const).find((sign) => this.tokens.accept(sign));
    return { item, occurrence: occurrence ?? "one" };
  }

  /** [52] ItemType */
  private itemType(): ItemTest {
    if (this.tokens.accept("item", "(")) {
      this.tokens.expect(")");
      return { kind: "item" };
    }
    const nodeTest = this.kindTest();
    if (nodeTest) return nodeTest;
    return { kind: "atomic", type: this.names.type(this.tokens.name("a type"), "atomic") };
  }
}

/**
 * Compiles an XPath 2.0 expression of a schema. The error of one that is wrong, or that checkr does
 * not support, says which part of it is the cause.
 */
export const compileXPath = (
  expression: string,
  context: StaticContext,
): { expression: Expression } | { error: string } => {
  try {
    return { expression: new Parser(expression, context).parse() };
  } catch (error) {
    if (error instanceof XPathStaticError) return { error: error.message };
    throw error;
  }
};
