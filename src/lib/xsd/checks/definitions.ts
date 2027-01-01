import { XsdVersion } from "@lib/types/xsdVersion.js";
import {
  directChildElements,
  directXsdChildren,
  namespaceOfPrefix,
  namespaceOfReference,
  targetNamespaceOf,
} from "@lib/xsd/utils/nodes.js";
import { SchemaDocuments } from "@lib/xsd/utils/notLoaded.js";
import { BUILTIN_BASES } from "@lib/xsd/utils/builtinBase.js";
import { BUILTIN_TYPE_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

/** The node that defines a type, the name of a built-in one, or undefined for a type that is not loaded (ADR-009). */
export type Type = Element | string | undefined;

type Kind = "type" | "element" | "attribute" | "group" | "attributeGroup" | "notation" | Constraint;
/** An xs:unique counts as a key. */
type Constraint = "key" | "keyref";

const CONSTRAINTS = new Map<string, Constraint>([
  ["key", "key"],
  ["unique", "key"],
  ["keyref", "keyref"],
]);

export const tokensOf = (node: Element, attribute: string): string[] =>
  node.getAttribute(attribute)?.match(/\S+/g) ?? [];

/** The local name of what a node declares or refers to. */
export const localNameOf = (node: Element): string =>
  (tokensOf(node, "name")[0] ?? tokensOf(node, "ref")[0]).replace(/^.*:/, "");

export const isTrue = (node: Element, attribute: string): boolean =>
  /^\s*(true|1)\s*$/.test(node.getAttribute(attribute) ?? "");

/** Without a particle, what the node holds is not part of the schema. */
export const occursNever = (node: Element): boolean =>
  Number(node.getAttribute("maxOccurs") ?? 1) === 0;

export const childrenOf = (node: Element): Element[] =>
  directChildElements(node).filter(({ localName }) => localName !== "annotation");

/** The xs:extension or xs:restriction of a complex type, when it has one. */
export const derivationOf = (complexType: Element): Element | undefined => {
  const [content] = childrenOf(complexType);
  return /^(simple|complex)Content$/.test(content?.localName) ? childrenOf(content)[0] : undefined;
};

/** Finds what the names in a schema refer to. The names must exist, and those of built-in types start with `xs:`. */
export class Definitions {
  /** Those of all schema documents. */
  readonly nodes: Element[];
  /** The target namespace of each xs:schema. */
  private namespaces: Map<Element, string>;
  /** The xs:defaultOpenContent of each xs:schema that has one. */
  private defaultOpenContents = new Map<Element, Element>();
  /** The global declarations and the identity constraints of each namespace, by kind and name. */
  private declared = new Map<string, Map<string, Element>>();

  constructor(
    readonly documents: SchemaDocuments,
    /** For a rule that differs per version: the checks and `Schema` ask for it where they apply the rule (ADR-028). */
    readonly xsdVersion: XsdVersion,
  ) {
    const { roots } = documents;
    this.nodes = documents.nodes;
    this.namespaces = new Map(roots.map((root) => [root, targetNamespaceOf(root)]));
    for (const node of documents.redefinitions.globals) {
      if (node.localName === "defaultOpenContent")
        this.defaultOpenContents.set(this.rootOf(node), node);
      this.declare(node.localName.replace(/^(simple|complex)Type$/, "type"), node);
    }
    for (const node of this.nodes) {
      const kind = CONSTRAINTS.get(node.localName);
      if (kind && node.hasAttribute("name")) this.declare(kind, node);
    }
  }

  private declare(kind: string, node: Element): void {
    const namespace = this.targetNamespaceAt(node);
    const declared = this.declared.get(namespace) ?? new Map<string, Element>();
    this.declared.set(
      namespace,
      declared.set(`${kind} ${node.getAttribute("name")?.trim()}`, node),
    );
  }

  /** The xs:schema that a node is in, or that an xs:override puts it in. Its defaults, such as `blockDefault`, apply to the node. */
  rootOf(node: Element): Element {
    return this.documents.homes.get(node) ?? node.ownerDocument.documentElement;
  }

  /** The target namespace of the xs:schema that a node is in. */
  targetNamespaceAt(node: Element): string {
    return this.namespaces.get(this.rootOf(node)) ?? "";
  }

  /** Whether one of the schema documents has this target namespace. */
  hasNamespace(namespace: string): boolean {
    return [...this.namespaces.values()].includes(namespace);
  }

  isGlobal(node: Element): boolean {
    const parent = node.parentNode as Element;
    const isInPlace = /^(redefine|override)$/.test(parent.localName) && this.documents.isResolved;
    return isInPlace || parent === this.rootOf(node);
  }

  /** The xs:defaultOpenContent of the xs:schema that a node is in. */
  defaultOpenContentAt(node: Element): Element | undefined {
    return this.defaultOpenContents.get(this.rootOf(node));
  }

  /** The declaration that an attribute of a node refers to; undefined when it is not loaded. */
  find(kind: Kind, node: Element, attribute = "ref"): Element | undefined {
    const [qname] = tokensOf(node, attribute);
    return qname ? this.lookUp(kind, qname, node) : undefined;
  }

  /** The heads of the substitution groups that an element is in: one at most in 1.0. */
  headsOf(element: Element): Element[] {
    return tokensOf(element, "substitutionGroup").flatMap(
      (qname) => this.lookUp("element", qname, element) ?? [],
    );
  }

  /** The identity constraints of an element, each once, with those that it refers to. One that is not loaded is left out. */
  constraintsOf(element: Element): Element[] {
    const found = childrenOf(element).flatMap((node) => {
      const kind = CONSTRAINTS.get(node.localName);
      if (!kind) return [];
      return node.hasAttribute("ref") ? (this.find(kind, node) ?? []) : node;
    });
    return [...new Set(found)];
  }

  /** The types that an attribute of a node names, then those that its xs:simpleType children define. */
  typesIn(node: Element, attribute: string): Type[] {
    const named = tokensOf(node, attribute).map((qname) =>
      qname.startsWith("xs:") ? qname : this.lookUp("type", qname, node),
    );
    return [...named, ...directXsdChildren(node, "simpleType")];
  }

  /** The type that a name in a document stands for, as an xsi:type has it. */
  typeNamed(qname: string, node: Element): Type {
    const [localName, prefix = ""] = qname.split(":").reverse();
    if (node.lookupNamespaceURI(prefix) !== XSD_NAMESPACE) return this.lookUp("type", qname, node);
    return BUILTIN_TYPE_NAMES[this.xsdVersion].has(localName) ? `xs:${localName}` : undefined;
  }

  /** The type of an element or attribute declaration, or of the one that it refers to, and that of an xs:alternative. */
  typeOf(declaration: Element | undefined): Type {
    if (!declaration) return undefined;
    const isElement = declaration.localName === "element";
    if (declaration.hasAttribute("ref"))
      return this.typeOf(this.find(isElement ? "element" : "attribute", declaration));
    if (declaration.hasAttribute("type")) return this.typesIn(declaration, "type")[0];
    const inline = childrenOf(declaration).find(({ localName }) => localName.endsWith("Type"));
    if (inline) return inline;
    if (declaration.hasAttribute("substitutionGroup"))
      return this.typeOf(this.find("element", declaration, "substitutionGroup"));
    return isElement ? "xs:anyType" : "xs:anySimpleType";
  }

  /** The namespace of what an xs:attribute or xs:element declares or refers to. */
  namespaceOf(node: Element): string {
    if (node.hasAttribute("ref")) {
      const [, prefix = ""] = tokensOf(node, "ref")[0].split(":").reverse();
      return namespaceOfReference(prefix, node);
    }
    if (node.hasAttribute("targetNamespace")) return targetNamespaceOf(node);
    const formDefault = `${node.localName}FormDefault`;
    const [form] = [...tokensOf(node, "form"), ...tokensOf(this.rootOf(node), formDefault)];
    const isQualified = this.isGlobal(node) || form === "qualified";
    return isQualified ? this.targetNamespaceAt(node) : "";
  }

  /** The namespace of names without a prefix in an XPath expression on a node, by `xpathDefaultNamespace` (Structures 1.1, 3.13.2). */
  xpathNamespaceOf(node: Element): string {
    const attribute = "xpathDefaultNamespace";
    const [namespace = "##local"] = [
      ...tokensOf(node, attribute),
      ...tokensOf(this.rootOf(node), attribute),
    ];
    if (namespace === "##defaultNamespace") return namespaceOfPrefix("", node) ?? "";
    if (namespace === "##targetNamespace") return this.targetNamespaceAt(node);
    return namespace === "##local" ? "" : namespace;
  }

  /** What the `block` of an element or complex type, or else the `blockDefault` of the schema, excludes. */
  blockOf(node: Element): string[] {
    const block = node.hasAttribute("block")
      ? tokensOf(node, "block")
      : tokensOf(this.rootOf(node), "blockDefault");
    return block.includes("#all") ? ["extension", "restriction", "substitution"] : block;
  }

  /** The derivations that an element blocks, itself or by its complex type (Structures 1.0, 3.3.4 and 3.3.6). */
  blockedBy(element: Element, type = this.typeOf(element)): string[] {
    const isComplex = typeof type === "object" && type.localName === "complexType";
    // Only an element can block substitution: a type ignores it in `blockDefault` (3.4.2)
    const byType = isComplex ? this.blockOf(type).filter((name) => name !== "substitution") : [];
    return [...new Set([...this.blockOf(element), ...byType])];
  }

  /** The type that a type derives from. A list and a union derive from xs:anySimpleType, a primitive type only in 1.0. */
  baseOf(type: Type): Type {
    if (type === undefined || type === "xs:anyType") return undefined;
    if (typeof type === "string") {
      const primitiveBase = this.xsdVersion === "1.1" ? "xs:anyAtomicType" : "xs:anySimpleType";
      return BUILTIN_BASES[type] ?? primitiveBase;
    }
    if (type.localName === "complexType") {
      const derivation = derivationOf(type);
      return derivation ? this.typesIn(derivation, "base")[0] : "xs:anyType";
    }
    const [variety] = childrenOf(type);
    return variety.localName === "restriction"
      ? this.typesIn(variety, "base")[0]
      : "xs:anySimpleType";
  }

  /** The global declaration of a name. */
  global(kind: Kind, namespace: string, localName: string): Element | undefined {
    return this.declared.get(namespace)?.get(`${kind} ${localName}`);
  }

  private lookUp(kind: Kind, qname: string, node: Element): Element | undefined {
    const { originals } = this.documents.redefinitions;
    if (originals.has(node)) return originals.get(node);
    const [localName, prefix = ""] = qname.split(":").reverse();
    return this.global(kind, namespaceOfReference(prefix, node), localName);
  }
}
