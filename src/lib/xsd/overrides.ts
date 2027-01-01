import { ValidationError } from "@lib/types/validation.js";
import { childrenOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { directXsdChildren } from "@lib/xsd/utils/nodes.js";

export interface Overrides {
  /** What stands in the place of each declaration that an xs:override replaces. */
  replacements: Map<Element, Element>;
  errors: ValidationError[];
}

/** Declarations by element and name: an xs:simpleType does not replace an xs:complexType. */
type Declarations = Map<string, Element>;

const keyOf = (node: Element): string => `${node.localName} ${tokensOf(node, "name")[0]}`;

const declarationsIn = (override: Element): Declarations =>
  new Map(childrenOf(override).map((node) => [keyOf(node), node]));

/** Structures 1.1, appendix F.2, 4: what the outer xs:override has goes before what the inner one has. */
const merge = (outer: Declarations, inner: Declarations): Declarations =>
  new Map([...inner, ...outer]);

/** Reports each name that an xs:override has twice. */
const duplicatesIn = (override: Element): ValidationError[] => {
  const last = declarationsIn(override);
  return childrenOf(override)
    .filter((node) => last.get(keyOf(node)) !== node)
    .map((node) =>
      invalid(`${tagOf(node)} is twice in one xs:override.`, tokensOf(node, "name")[0] ?? ""),
    );
};

/**
 * Finds what the xs:override elements of a schema replace (Structures 1.1, 4.2.5), in the schemas that they name and in all
 * that those include or override. The specification makes a new version of each such schema. Two versions of one schema
 * always declare some name in two ways, so here each declaration has at most one replacement.
 */
export const findOverrides = (
  main: Element,
  roots: Element[],
  targets: Map<Element, Element>,
): Overrides => {
  const overrides = roots.flatMap((root) => directXsdChildren(root, "override"));
  if (overrides.length === 0) return { replacements: new Map(), errors: [] };

  const numbers = new Map<Element, number>();
  const numberOf = (node: Element): number => {
    if (!numbers.has(node)) numbers.set(node, numbers.size);
    return numbers.get(node)!;
  };
  /** What stands in the place of each declaration, by the ways that lead to its schema. */
  const found = new Map<Element, Set<Element>>();
  const place = (node: Element, outer: Declarations): void => {
    const replacement = outer.get(keyOf(node)) ?? node;
    found.set(node, (found.get(node) ?? new Set<Element>()).add(replacement));
  };

  const seen = new Set<string>();
  const visit = (root: Element | undefined, outer: Declarations): void => {
    if (!root) return;
    const key = [root, ...[...outer.values()].sort((a, b) => numberOf(a) - numberOf(b))];
    const version = key.map(numberOf).join(" ");
    if (seen.has(version)) return;
    seen.add(version);
    for (const node of childrenOf(root)) {
      const target = targets.get(node);
      switch (node.localName) {
        case "import":
          visit(target, new Map());
          break;
        case "include":
          visit(target, outer);
          break;
        case "override":
          visit(target, merge(outer, declarationsIn(node)));
          break;
        case "redefine":
          childrenOf(node).forEach((child) => place(child, outer));
          visit(target, new Map());
          break;
        default:
          place(node, outer);
      }
    }
  };
  visit(main, new Map());

  const replacements = new Map<Element, Element>();
  const errors = overrides.flatMap(duplicatesIn);
  for (const [node, [first, ...others]] of found) {
    if (first !== node) replacements.set(node, first);
    if (others.length > 0)
      errors.push(
        invalid(
          `${tagOf(node)} is overridden in one way and used in another.`,
          tokensOf(node, "name")[0] ?? "",
        ),
      );
  }
  return { replacements, errors };
};
