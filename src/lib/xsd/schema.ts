import { AttributeUses, Attributes } from "@lib/xsd/checks/attributeUses.js";
import { Content, contentOf } from "@lib/xsd/checks/content.js";
import { Definitions, Type, childrenOf, isTrue, localNameOf } from "@lib/xsd/checks/definitions.js";
import { exclusionOf } from "@lib/xsd/checks/exclusions.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { Particle, contentModelOf } from "@lib/xsd/checks/particles.js";
import { SimpleType } from "@lib/xsd/checks/simpleType.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import {
  NameTest,
  includesNamespace,
  namespaceConstraintOf,
} from "@lib/xsd/utils/attributeWildcard.js";
import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { directXsdChildren } from "@lib/xsd/utils/nodes.js";

/** What an xs:element says about the elements that match it. */
export interface ElementDeclaration {
  name: string;
  type: Type;
  isAbstract: boolean;
  isNillable: boolean;
  default?: string;
  fixed?: string;
  /** The derivations that an xsi:type may not use. */
  block: string[];
  /** The xs:key, xs:unique and xs:keyref nodes. */
  constraints: Element[];
}

/** What a type says about an element and its content. */
export interface TypeDefinition {
  type: Type;
  isAbstract: boolean;
  /** Undefined when a part of it is not loaded (ADR-009). */
  content: Content["kind"] | undefined;
  /** For simple content; undefined when it is not loaded. */
  simpleType?: SimpleType;
  /** For element-only and mixed content; undefined when that has no child elements. */
  model?: Particle;
  attributes: Attributes;
}

const elementsIn = (particle: Particle): Element[] =>
  particle.kind === "element" ? [particle.node] : particle.parts.flatMap(elementsIn);

const isLoaded = ({ kind, parts }: Particle): boolean =>
  kind !== "unknown" && parts.every(isLoaded);

/** Gives the value for a key, and remembers it. */
const remembered = <K, V>(known: Map<K, V>, key: K, find: () => V): V => {
  let value = known.get(key);
  if (value === undefined) {
    value = find();
    known.set(key, value);
  }
  return value;
};

/** A schema without mistakes. It looks up a declaration or type when it is asked for, so a type may contain itself. */
export class Schema {
  private declarations = new Map<Element, ElementDeclaration>();
  private wildcards = new Map<Particle, Map<Element, NameTest>>();
  private types = new Map<Type, TypeDefinition>();
  /** The namespaces that an xs:import names: their declarations are not loaded (ADR-009). */
  private imported: Set<string>;

  constructor(
    readonly definitions: Definitions,
    readonly simpleTypes: SimpleTypes,
    readonly substitutions: Substitutions,
    private attributeUses: AttributeUses,
  ) {
    this.imported = new Set(
      directXsdChildren(definitions.root, "import").map((n) => n.getAttribute("namespace") ?? ""),
    );
  }

  /** Whether the namespace can have declarations that are not loaded. */
  isImported(namespace: string | null): boolean {
    return this.imported.has(namespace ?? "");
  }

  /** The global declaration of an element, or undefined. */
  globalElement(node: Element): ElementDeclaration | undefined {
    const found = this.definitions.global("element", node.namespaceURI ?? "", node.localName);
    return found && this.declarationOf(found);
  }

  /** What an xs:element declares, or the one that it refers to; undefined when that is not loaded. */
  declarationOf(node: Element): ElementDeclaration | undefined {
    const element = node.hasAttribute("ref") ? this.definitions.find("element", node) : node;
    return (
      element &&
      remembered(this.declarations, element, () => ({
        name: localNameOf(element),
        type: this.definitions.typeOf(element),
        isAbstract: isTrue(element, "abstract"),
        isNillable: isTrue(element, "nillable"),
        default: element.getAttribute("default") ?? undefined,
        fixed: element.getAttribute("fixed") ?? undefined,
        block: this.definitions.blockOf(element),
        constraints: childrenOf(element).filter(
          ({ localName, namespaceURI }) =>
            namespaceURI === XSD_NAMESPACE && /^(key|unique|keyref)$/.test(localName),
        ),
      }))
    );
  }

  /** Which elements an xs:any accepts in a content model. */
  wildcardOf(any: Element, model: Particle): NameTest {
    const inModel = remembered(this.wildcards, model, () => new Map<Element, NameTest>());
    return remembered(inModel, any, () => {
      const isSibling: NameTest = (namespace, localName) =>
        elementsIn(model).some((element) =>
          this.substitutions.matchesOf(element).has(`${namespace} ${localName}`),
        );
      const constraint = namespaceConstraintOf(any);
      const excludes = exclusionOf(any, this.definitions, isSibling);
      return (namespace, localName) =>
        includesNamespace(constraint, namespace) && !excludes?.(namespace, localName);
    });
  }

  definitionOf(type: Type): TypeDefinition {
    return remembered(this.types, type, () => {
      const model = contentModelOf(type, this.definitions);
      const isKnown = !model || isLoaded(model);
      return {
        type,
        isAbstract: typeof type === "object" && isTrue(type, "abstract"),
        content: isKnown ? contentOf(type, this.definitions)?.kind : undefined,
        simpleType: this.simpleTypes.typeOf(type),
        model,
        attributes: this.attributeUses.attributesOf(type),
      };
    });
  }
}
