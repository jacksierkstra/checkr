import { derivesFrom } from "@lib/xsd/xpath/cast.js";
import { Axis, ItemTest, NodeTest, SequenceType } from "@lib/xsd/xpath/expression.js";
import { Item, XPathNode, isNode } from "@lib/xsd/xpath/item.js";

const descendants = (node: XPathNode, found: XPathNode[] = []): XPathNode[] => {
  for (const child of node.children) {
    found.push(child);
    descendants(child, found);
  }
  return found;
};

const withDescendants = (node: XPathNode): XPathNode[] => descendants(node, [node]);

const ancestors = ({ parent }: XPathNode): XPathNode[] => {
  const found = [];
  for (let node = parent; node; node = node.parent) found.push(node);
  return found;
};

/** The nodes before or after a node in its parent, in document order. An attribute has none. */
const siblings = (node: XPathNode, side: "before" | "after"): XPathNode[] => {
  if (!node.parent || node.kind === "attribute") return [];
  const at = node.parent.children.indexOf(node);
  return side === "before" ? node.parent.children.slice(0, at) : node.parent.children.slice(at + 1);
};

const following = (node: XPathNode): XPathNode[] => [
  // What is in the element of an attribute comes after the attribute
  ...(node.kind === "attribute" && node.parent ? descendants(node.parent) : []),
  ...[node, ...ancestors(node)].flatMap((from) => siblings(from, "after").flatMap(withDescendants)),
];

const preceding = (node: XPathNode): XPathNode[] =>
  [node, ...ancestors(node)].flatMap((from) =>
    siblings(from, "before").flatMap(withDescendants).reverse(),
  );

/** The nodes of each axis, the nearest first (XPath 2.0, 3.2.1.1). */
const AXES: Record<Axis, (node: XPathNode) => XPathNode[]> = {
  child: (node) => node.children,
  descendant: (node) => descendants(node),
  attribute: (node) => node.attributes,
  self: (node) => [node],
  "descendant-or-self": withDescendants,
  "following-sibling": (node) => siblings(node, "after"),
  following,
  parent: ({ parent }) => (parent ? [parent] : []),
  ancestor: ancestors,
  "preceding-sibling": (node) => siblings(node, "before").reverse(),
  preceding,
  "ancestor-or-self": (node) => [node, ...ancestors(node)],
};

/** The axes that go back through the document. */
export const REVERSE_AXES = new Set<Axis>([
  "parent",
  "ancestor",
  "preceding-sibling",
  "preceding",
  "ancestor-or-self",
]);

const matchesNode = (node: XPathNode, { kind, name, type, nillable }: NodeTest): boolean => {
  if (kind !== "node" && kind !== node.kind) return false;
  if (name?.namespace !== undefined && name.namespace !== node.name?.namespace) return false;
  if (name?.localName !== undefined && name.localName !== node.name?.localName) return false;
  if (type === undefined) return true;
  return derivesFrom(node.type!, type) && (!node.isNil || nillable === true);
};

export const nodesOn = (axis: Axis, test: NodeTest, node: XPathNode): XPathNode[] =>
  AXES[axis](node).filter((found) => matchesNode(found, test));

const matchesItem = (item: Item, test: ItemTest): boolean => {
  if (test.kind === "item") return true;
  if (test.kind === "atomic") return !isNode(item) && derivesFrom(item.type, test.type);
  return isNode(item) && matchesNode(item, test);
};

/** `instance of` (XPath 2.0, 2.5.4.1). */
export const isInstance = (items: Item[], { item, occurrence }: SequenceType): boolean => {
  if (!item) return items.length === 0;
  if (items.length === 0 && (occurrence === "one" || occurrence === "+")) return false;
  if (items.length > 1 && (occurrence === "one" || occurrence === "?")) return false;
  return items.every((found) => matchesItem(found, item));
};

export const rootOf = (node: XPathNode): XPathNode => ancestors(node).at(-1) ?? node;

/** The nodes of a tree in document order, each once. */
export class DocumentOrder {
  private readonly places = new Map<XPathNode, number>();

  sort(nodes: Iterable<XPathNode>): XPathNode[] {
    const unique = [...new Set(nodes)];
    return unique.length > 1 ? unique.sort((a, b) => this.compare(a, b)) : unique;
  }

  /** Negative when `a` comes first. */
  compare(a: XPathNode, b: XPathNode): number {
    return this.placeOf(a) - this.placeOf(b);
  }

  private placeOf(node: XPathNode): number {
    // An expression only sees the tree of its context item
    if (this.places.size === 0)
      for (const element of withDescendants(rootOf(node)))
        for (const each of [element, ...element.attributes])
          this.places.set(each, this.places.size);
    return this.places.get(node)!;
  }
}
