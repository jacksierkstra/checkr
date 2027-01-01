import { ValidationError } from "@lib/types/validation.js";
import { Definitions, Type, derivationOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directXsdChildren, namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";
import { compileXPath } from "@lib/xsd/xpath/compile.js";
import { evaluateXPath } from "@lib/xsd/xpath/evaluate.js";
import { Expression } from "@lib/xsd/xpath/expression.js";
import { AtomicValue, XPathNode } from "@lib/xsd/xpath/item.js";
import { StaticContext } from "@lib/xsd/xpath/names.js";

/** An xs:assert or xs:assertion, or the test of an xs:alternative. */
export interface Assertion {
  /** The expression as the schema has it. */
  test: string;
  expression: Expression;
  /** What the names in the expression mean. */
  names: Pick<StaticContext, "namespaceOf" | "elementNamespace">;
}

/** The assertions of a schema, and the tests of its alternatives. Each is compiled once, also when no type that is used has it. */
export class Assertions {
  readonly errors: ValidationError[] = [];
  private compiled = new Map<Element, Assertion>();

  constructor(private definitions: Definitions) {
    for (const node of definitions.nodes)
      if (/^(assert|assertion|alternative)$/.test(node.localName) && node.hasAttribute("test"))
        this.compile(node);
  }

  private compile(node: Element): void {
    const test = node.getAttribute("test") ?? "";
    const names = {
      namespaceOf: (prefix: string) => namespaceOfPrefix(prefix, node),
      elementNamespace: this.definitions.xpathNamespaceOf(node),
    };
    const variables = node.localName === "alternative" ? [] : ["value"];
    const result = compileXPath(test, { ...names, variables });
    if ("error" in result)
      this.errors.push(
        invalid(`The test "${test}" of ${tagOf(node)} is wrong: ${result.error}`, test),
      );
    else this.compiled.set(node, { test, expression: result.expression, names });
  }

  /** The test of an xs:alternative; undefined for one without, and for any other node. */
  testOf(node: Element): Assertion | undefined {
    return this.compiled.get(node);
  }

  /** The assertions directly in a node. */
  in(node: Element, kind: "assert" | "assertion"): Assertion[] {
    return directXsdChildren(node, kind).map((child) => this.compiled.get(child)!);
  }

  /** The xs:assert elements of a complex type, those of its base first (Structures 1.1, 3.4.2.1). */
  ofType(type: Type): Assertion[] {
    if (typeof type !== "object" || type.localName !== "complexType") return [];
    const inherited = this.ofType(this.definitions.baseOf(type));
    return [...inherited, ...this.in(derivationOf(type) ?? type, "assert")];
  }
}

/** Why an assertion does not hold, or undefined when it does. An error in the evaluation is a reason too (ADR-029). */
export const assertionFault = (
  { test, expression, names }: Assertion,
  value: AtomicValue[],
  item?: XPathNode,
): string | undefined => {
  const result = evaluateXPath(expression, {
    ...names,
    item,
    variables: new Map([["value", value]]),
    now: new Date().toISOString(),
  });
  if ("error" in result) return `must satisfy the assertion "${test}" (${result.error})`;
  return result.holds ? undefined : `must satisfy the assertion "${test}"`;
};
