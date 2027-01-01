import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import { calculate, isArithmetic } from "@lib/xsd/xpath/arithmetic.js";
import { DocumentOrder, REVERSE_AXES, isInstance, nodesOn } from "@lib/xsd/xpath/axes.js";
import { canCast, castTo, derivesFrom, isNumeric, nameOf, numberOf } from "@lib/xsd/xpath/cast.js";
import {
  GENERAL_COMPARISONS,
  compareAny,
  compareSingle,
  isGeneralComparison,
  isValueComparison,
} from "@lib/xsd/xpath/compareItems.js";
import { XPathError } from "@lib/xsd/xpath/error.js";
import { Expression } from "@lib/xsd/xpath/expression.js";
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
} from "@lib/xsd/xpath/item.js";
import { LIBRARY, effectiveBoolean, focusOf } from "@lib/xsd/xpath/library.js";
import { zoneOf } from "@lib/xsd/xpath/moments.js";

type Kind<K> = Extract<Expression, { kind: K }>;
type Binary = Kind<"binary">;
type Cast = Extract<Expression, { optional: boolean }>;

/** What changes from one part of an expression to another. */
interface Scope {
  focus?: Focus;
  variables: Map<string, Item[]>;
}

/** A longer range would take the memory of the process, and no document needs one. */
const MAX_RANGE = 1_000_000;

const nodeOf = (item: Item): XPathNode =>
  isNode(item) ? item : fail(`Expected a node, but found an ${item.type}`);

const NODE_SETS: Record<string, (left: XPathNode[], right: Set<XPathNode>) => XPathNode[]> = {
  union: (left, right) => [...left, ...right],
  intersect: (left, right) => left.filter((node) => right.has(node)),
  except: (left, right) => left.filter((node) => !right.has(node)),
};

/** `a to b` (XPath 2.0, 3.3.1). */
const rangeOf = (left: AtomicValue[], right: AtomicValue[]): Item[] => {
  const [first, last] = [left, right].map((values) => {
    const value = atMostOne(values);
    if (!value) return NaN;
    if (value.type !== UNTYPED && !derivesFrom(value.type, "xs:integer"))
      fail(`A range needs integers, but found an ${value.type}`);
    return numberOf(castTo(value, "xs:integer"));
  });
  const length = last - first + 1;
  if (!(length > 0)) return [];
  if (length > MAX_RANGE) fail(`The range from ${first} to ${last} is too long`);
  return Array.from({ length }, (_, i) => integerValue(first + i));
};

/** Evaluates one compiled expression for one context item. */
class Evaluator {
  private readonly implicitZone: number;
  private readonly order = new DocumentOrder();

  constructor(private readonly context: DynamicContext) {
    this.implicitZone = zoneOf(context.now) ?? 0;
  }

  evaluate(expression: Expression, scope: Scope): Item[] {
    switch (expression.kind) {
      case "literal":
        return [{ type: expression.type, text: expression.value }];
      case "variable":
        return scope.variables.get(expression.name)!;
      case "context":
        return [focusOf(scope).item];
      case "root":
        // The root of what an expression sees is an element, and `/` only selects a document
        return fail("There is no document node for a / at the start of a path");
      case "sequence":
        return expression.items.flatMap((item) => this.evaluate(item, scope));
      case "binary":
        return this.binary(expression, scope);
      case "unary":
        return this.unary(expression, scope);
      case "cast":
        return this.cast(expression, scope);
      case "castable":
        return [booleanValue(this.isCastable(expression, scope))];
      case "instance":
        return [
          booleanValue(isInstance(this.evaluate(expression.operand, scope), expression.type)),
        ];
      case "if":
        return this.evaluate(
          this.holds(expression.condition, scope) ? expression.whenTrue : expression.whenFalse,
          scope,
        );
      case "binding":
        return this.binding(expression, scope);
      case "call":
        return LIBRARY[expression.name](
          expression.args.map((argument) => this.evaluate(argument, scope)),
          { focus: scope.focus, context: this.context, implicitZone: this.implicitZone },
        );
      case "path":
        return this.path(expression, scope);
      case "step":
        return this.step(expression, scope);
      case "filter":
        return this.filter(
          this.evaluate(expression.base, scope),
          expression.predicates,
          scope.variables,
        );
    }
  }

  holds(expression: Expression, scope: Scope): boolean {
    return effectiveBoolean(this.evaluate(expression, scope));
  }

  private values(expression: Expression, scope: Scope): AtomicValue[] {
    return atomize(this.evaluate(expression, scope));
  }

  private nodes(expression: Expression, scope: Scope): XPathNode[] {
    return this.evaluate(expression, scope).map(nodeOf);
  }

  private binary(expression: Binary, scope: Scope): Item[] {
    const { operator, left, right } = expression;
    if (operator === "and")
      return [booleanValue(this.holds(left, scope) && this.holds(right, scope))];
    if (operator === "or")
      return [booleanValue(this.holds(left, scope) || this.holds(right, scope))];
    if (operator in NODE_SETS) {
      const others = new Set(this.nodes(right, scope));
      return this.order.sort(NODE_SETS[operator](this.nodes(left, scope), others));
    }
    if (operator === "is" || operator === "<<" || operator === ">>")
      return this.compareNodes(expression, scope);
    return this.combineValues(expression, scope);
  }

  /** The operators that take the values of their operands. */
  private combineValues({ operator, left, right }: Binary, scope: Scope): Item[] {
    const [first, second] = [this.values(left, scope), this.values(right, scope)];
    if (isGeneralComparison(operator)) {
      const comparison = GENERAL_COMPARISONS[operator];
      return [booleanValue(compareAny(comparison, first, second, this.implicitZone))];
    }
    if (isValueComparison(operator)) {
      const result = compareSingle(operator, first, second, this.implicitZone);
      return result === undefined ? [] : [booleanValue(result)];
    }
    if (!isArithmetic(operator)) return rangeOf(first, second);
    const [a, b] = [atMostOne(first), atMostOne(second)];
    return a && b ? [calculate(operator, a, b, this.implicitZone)] : [];
  }

  /** XPath 2.0, 3.5.3. */
  private compareNodes({ operator, left, right }: Binary, scope: Scope): Item[] {
    const [a, b] = [atMostOne(this.nodes(left, scope)), atMostOne(this.nodes(right, scope))];
    if (!a || !b) return [];
    if (operator === "is") return [booleanValue(a === b)];
    const order = this.order.compare(a, b);
    return [booleanValue(operator === "<<" ? order < 0 : order > 0)];
  }

  private unary({ operator, operand }: Kind<"unary">, scope: Scope): Item[] {
    const value = atMostOne(this.values(operand, scope));
    if (!value) return [];
    const result = calculate("*", value, integerValue(operator === "-" ? -1 : 1), 0);
    return isNumeric(result) ? [result] : fail(`An ${value.type} has no sign`);
  }

  private cast({ operand, type, optional }: Cast, scope: Scope): Item[] {
    const value = atMostOne(this.values(operand, scope));
    if (!value) return optional ? [] : fail(`Nothing cannot become an ${type}`);
    return [this.castValue(value, type)];
  }

  private isCastable({ operand, type, optional }: Cast, scope: Scope): boolean {
    const values = this.values(operand, scope);
    if (values.length !== 1) return optional && values.length === 0;
    return canCast(values[0], type, (value) => this.castValue(value, type));
  }

  private castValue(value: AtomicValue, type: string): AtomicValue {
    if (type !== "xs:QName" || primitiveOf(value.type) !== "xs:string") return castTo(value, type);
    const { namespaceOf, elementNamespace } = this.context;
    return nameOf(value.text, (prefix) => (prefix ? namespaceOf(prefix) : elementNamespace));
  }

  private binding(expression: Kind<"binding">, scope: Scope): Item[] {
    const { binder, variable, source, body } = expression;
    const items = this.evaluate(source, scope);
    const within = (item: Item): Scope => ({
      ...scope,
      variables: new Map(scope.variables).set(variable, [item]),
    });
    if (binder === "for") return items.flatMap((item) => this.evaluate(body, within(item)));
    const holds = (item: Item): boolean => this.holds(body, within(item));
    return [booleanValue(binder === "some" ? items.some(holds) : items.every(holds))];
  }

  /** XPath 2.0, 3.2: nodes come once and in document order, and values stay as they are. */
  private path({ left, right }: Kind<"path">, scope: Scope): Item[] {
    const from = this.nodes(left, scope);
    const found = from.flatMap((item, i) =>
      this.evaluate(right, { ...scope, focus: { item, position: i + 1, size: from.length } }),
    );
    const isSorted = from.length === 1 && right.kind === "step";
    if (isSorted || !found.some(isNode)) return found;
    return this.order.sort(found.map(nodeOf));
  }

  private step({ axis, test, predicates }: Kind<"step">, scope: Scope): Item[] {
    const nodes = nodesOn(axis, test, nodeOf(focusOf(scope).item));
    const found = this.filter(nodes, predicates, scope.variables);
    return REVERSE_AXES.has(axis) ? found.reverse() : found;
  }

  private filter(items: Item[], predicates: Expression[], variables: Scope["variables"]): Item[] {
    return predicates.reduce(
      (left, predicate) =>
        left.filter((item, i) => {
          const position = i + 1;
          const focus = { item, position, size: left.length };
          const result = this.evaluate(predicate, { focus, variables });
          const [only] = result;
          return result.length === 1 && !isNode(only) && isNumeric(only)
            ? numberOf(only) === position
            : effectiveBoolean(result);
        }),
      items,
    );
  }
}

/**
 * Whether a compiled expression is true for the context item, by its effective boolean value. An error in the
 * evaluation, such as a value of the wrong type, gives the reason.
 */
export const evaluateXPath = (
  expression: Expression,
  context: DynamicContext,
): { holds: boolean } | { error: string } => {
  const { item, variables = new Map<string, Item[]>() } = context;
  const focus = item && { item, position: 1, size: 1 };
  try {
    return { holds: new Evaluator(context).holds(expression, { focus, variables }) };
  } catch (error) {
    if (error instanceof XPathError) return { error: error.message };
    throw error;
  }
};
