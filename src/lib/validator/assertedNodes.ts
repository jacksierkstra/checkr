import { Assessments, Value, isNamespaceDeclaration } from "@lib/validator/assessment.js";
import {
  SimpleType,
  accepts,
  memberOf,
  normalizeFor,
  valuesOf,
} from "@lib/xsd/checks/simpleType.js";
import { nameKey, namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";
import { AtomicValue, UNTYPED, XPathNode } from "@lib/xsd/xpath/item.js";

const untyped = (text: string): AtomicValue[] => [{ type: UNTYPED, text }];

/** The typed value, or undefined when it is not valid. The prefixes in it are those of the element. */
export const validValuesOf = ({ raw, type }: Value, element: Element): AtomicValue[] | undefined =>
  type && accepts(type, raw)
    ? valuesOf(type, raw, (prefix) => namespaceOfPrefix(prefix, element))
    : undefined;

/** The nearest built-in type of a value. Lists have none of their own, and a union has that of the member. */
const typeNameOf = (type: SimpleType, raw: string): string => {
  if (type.variety === "atomic") return type.builtin;
  const member = type.variety === "union" ? memberOf(type, raw) : undefined;
  return member ? typeNameOf(member, raw) : "xs:anySimpleType";
};

const textNode = (text: string, parent: XPathNode): XPathNode => ({
  kind: "text",
  parent,
  children: [],
  attributes: [],
  text,
  typedValue: untyped(text),
});

const attributeNode = (
  name: XPathNode["name"],
  value: Value,
  element: Element,
  parent: XPathNode,
): XPathNode => {
  const { raw, type } = value;
  const text = type ? normalizeFor(raw, type) : raw;
  return {
    kind: "attribute",
    name,
    parent,
    children: [],
    attributes: [],
    text,
    type: type ? typeNameOf(type, raw) : UNTYPED,
    get typedValue() {
      return validValuesOf(value, element) ?? untyped(text);
    },
  };
};

/**
 * What an assertion sees of an element and what is in it (Structures 1.1, 3.13.4). The element of the assertion itself
 * has no parent and no type. Each part is read when an expression asks for it: most ask for little.
 */
export class AssertedElement implements XPathNode {
  readonly kind = "element";
  private knownChildren?: XPathNode[];
  private knownAttributes?: XPathNode[];

  constructor(
    private element: Element,
    private assessments: Assessments,
    readonly parent?: XPathNode,
  ) {}

  private get assessment() {
    return this.assessments.get(this.element);
  }

  get name() {
    const { namespaceURI, localName, prefix } = this.element;
    return { namespace: namespaceURI ?? "", localName, prefix: prefix ?? undefined };
  }

  get text(): string {
    const value = this.assessment?.value;
    if (!value) return this.element.textContent ?? "";
    return this.parent && value.type ? normalizeFor(value.raw, value.type) : value.raw;
  }

  get type(): string {
    if (!this.parent) return "xs:anyType";
    if (!this.assessment) return "xs:untyped";
    const { value, definition } = this.assessment;
    const { simpleType, content } = definition;
    return content === "simple" && simpleType
      ? typeNameOf(simpleType, value?.raw ?? "")
      : "xs:anyType";
  }

  get isNil(): boolean {
    return this.assessment?.isNil ?? false;
  }

  get typedValue(): AtomicValue[] | undefined {
    const { assessment, text } = this;
    if (!this.parent || !assessment) return untyped(text);
    const { isNil, value, definition } = assessment;
    if (isNil || definition.content === "empty") return [];
    if (definition.content === "elements") return undefined;
    return (value && validValuesOf(value, this.element)) ?? untyped(text);
  }

  get children(): XPathNode[] {
    this.knownChildren ??= this.assessment?.value ? this.ownText() : this.readChildren();
    return this.knownChildren;
  }

  get attributes(): XPathNode[] {
    this.knownAttributes ??= this.readAttributes();
    return this.knownAttributes;
  }

  get namespaces(): Map<string, string> {
    const found = new Map<string, string>();
    for (let at: Node | null = this.element; at?.nodeType === 1; at = at.parentNode)
      for (const attr of Array.from((at as Element).attributes).filter(isNamespaceDeclaration)) {
        const prefix = attr.name === "xmlns" ? "" : attr.localName;
        if (!found.has(prefix)) found.set(prefix, attr.value);
      }
    // An empty one takes the default namespace away
    return new Map([...found].filter(([, namespace]) => namespace));
  }

  /** The text of a simple value, which may be a default. */
  private ownText(): XPathNode[] {
    return this.text ? [textNode(this.text, this)] : [];
  }

  /** Without comments and processing instructions, so text on both sides of one is one node. */
  private readChildren(): XPathNode[] {
    const found: XPathNode[] = [];
    let text = "";
    const endText = (): void => {
      // Between the elements of element-only content, whitespace is no node
      const isIgnored = this.parent && this.assessment?.definition.content === "elements";
      if (isIgnored ? /[^ \t\n\r]/.test(text) : text) found.push(textNode(text, this));
      text = "";
    };
    for (const node of Array.from(this.element.childNodes)) {
      if (node.nodeType === 3 || node.nodeType === 4) text += node.nodeValue ?? "";
      if (node.nodeType !== 1) continue;
      endText();
      found.push(new AssertedElement(node as Element, this.assessments, this));
    }
    endText();
    return found;
  }

  private readAttributes(): XPathNode[] {
    const { element } = this;
    const absent = new Map(this.assessment?.attributes);
    const present = Array.from(element.attributes)
      .filter((attr) => !isNamespaceDeclaration(attr))
      .map((attr) => {
        const key = nameKey(attr);
        const value = absent.get(key) ?? { raw: attr.value };
        absent.delete(key);
        const { namespaceURI, localName, prefix } = attr;
        const name = { namespace: namespaceURI ?? "", localName, prefix: prefix ?? undefined };
        return attributeNode(name, value, element, this);
      });
    const defaults = [...absent].map(([key, value]) => {
      const [namespace, localName] = key.split(" ");
      return attributeNode({ namespace, localName }, value, element, this);
    });
    return [...present, ...defaults];
  }
}
