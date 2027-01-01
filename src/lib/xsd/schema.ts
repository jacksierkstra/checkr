import { Alternative, Alternatives } from "@lib/xsd/checks/alternatives.js";
import { Assertion, Assertions } from "@lib/xsd/checks/assertions.js";
import {
  AttributeUses,
  Attributes,
  isInheritable,
  isRequired,
} from "@lib/xsd/checks/attributeUses.js";
import { Content, contentOf } from "@lib/xsd/checks/content.js";
import { Definitions, Type, isTrue, localNameOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { fixedValueOf } from "@lib/xsd/checks/fixedValues.js";
import {
  ContentModel,
  Particle,
  contentModelOf,
  wildcardConstraintOf,
} from "@lib/xsd/checks/particles.js";
import { SimpleType } from "@lib/xsd/checks/simpleType.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import { NameConstraint, NameTest, allowsName } from "@lib/xsd/utils/attributeWildcard.js";
import { nameKey, namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

/** What an xs:element says about the elements that match it. */
export interface ElementDeclaration {
  name: string;
  type: Type;
  isAbstract: boolean;
  isNillable: boolean;
  default?: string;
  fixed?: string;
  /** The derivations that an xsi:type may not use, by the element or its type. */
  block: string[];
  /** The types that its attributes choose from instead of `type`; empty when it always has that one. */
  alternatives: Alternative[];
  /** The xs:key, xs:unique and xs:keyref nodes, also those of another element that it refers to. */
  constraints: Element[];
}

/** What an xs:attribute says about the attributes that match it, with what it takes from the one that it refers to. */
export interface AttributeDeclaration {
  name: string;
  isRequired: boolean;
  isInheritable: boolean;
  /** An absent attribute gets the fixed value, or else this one. */
  default?: string;
  fixed?: string;
  /** Undefined when it is not loaded (ADR-009). */
  simpleType?: SimpleType;
}

/** What a type says about an element and its content. */
export interface TypeDefinition {
  type: Type;
  isAbstract: boolean;
  /** Undefined when a part of it is not loaded (ADR-009). */
  content: Content["kind"] | undefined;
  /** For simple content; undefined when it is not loaded. */
  simpleType?: SimpleType;
  /** For element-only and mixed content; undefined when that cannot have child elements. */
  model?: ContentModel;
  attributes: Pick<Attributes, "wildcard" | "isKnown"> & {
    /** By namespace and name. */
    uses: Map<string, AttributeDeclaration>;
  };
  /** Of a complex type, with those of its base. */
  assertions: Assertion[];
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

/** The classes that read the schema document. */
interface SchemaParts {
  definitions: Definitions;
  simpleTypes: SimpleTypes;
  substitutions: Substitutions;
  attributeUses: AttributeUses;
  assertions: Assertions;
  alternatives: Alternatives;
}

/** A schema without mistakes. It looks up a declaration or type when it is asked for, so a type may contain itself. */
export class Schema {
  private declarations = new Map<Element, ElementDeclaration>();
  private attributes = new Map<Element, AttributeDeclaration>();
  private wildcards = new Map<Particle, Map<Element, NameConstraint>>();
  private types = new Map<Type, TypeDefinition>();
  private localTypes = new Map<Type, Map<string, Type>>();

  private definitions: Definitions;
  private simpleTypes: SimpleTypes;
  private substitutions: Substitutions;
  private attributeUses: AttributeUses;
  private assertions: Assertions;
  private alternatives: Alternatives;

  constructor(parts: SchemaParts) {
    this.definitions = parts.definitions;
    this.simpleTypes = parts.simpleTypes;
    this.substitutions = parts.substitutions;
    this.attributeUses = parts.attributeUses;
    this.assertions = parts.assertions;
    this.alternatives = parts.alternatives;
  }

  /** Whether an xs:attribute may refer to `xsi:type` and the like. 1.0 mode never finds such an attribute in a document. */
  get hasXsiAttributes(): boolean {
    return this.definitions.xsdVersion === "1.1";
  }

  /** Whether a child that both an xs:element and an xs:any can take goes to the first. In 1.0 no schema has such a child. */
  get elementsWin(): boolean {
    return this.definitions.xsdVersion === "1.1";
  }

  /** Whether identity constraints leave out what a wildcard skips (Structures 1.1, 3.11.4). */
  get ignoresSkipped(): boolean {
    return this.definitions.xsdVersion === "1.1";
  }

  /** The global declaration of an element, or undefined. */
  globalElement(node: Element): ElementDeclaration | undefined {
    const found = this.definitions.global("element", node.namespaceURI ?? "", node.localName);
    return found && this.declarationOf(found);
  }

  /** The global declaration of an attribute, or undefined. */
  globalAttribute(attr: Attr): AttributeDeclaration | undefined {
    const found = this.definitions.global("attribute", attr.namespaceURI ?? "", attr.localName);
    return found && this.attributeOf(found);
  }

  /**
   * Whether a name in the namespace that the schema does not declare exists nowhere; false when a schema that is not
   * loaded may declare it (ADR-009), and undefined when this schema says nothing about the namespace.
   */
  isComplete(namespace: string): boolean | undefined {
    if (this.definitions.unloaded.has(namespace)) return false;
    return namespace === this.definitions.targetNamespace ? true : undefined;
  }

  /** The key that an xs:keyref refers to. It is not loaded when only another schema may declare it (ADR-009). */
  keyOf(keyref: Element): { name: string; isDeclared: boolean; isLoaded: boolean } {
    const [name, prefix = ""] = tokensOf(keyref, "refer")[0].split(":").reverse();
    const isDeclared = this.definitions.find("key", keyref, "refer") !== undefined;
    const namespace = namespaceOfPrefix(prefix, keyref) ?? "";
    return { name, isDeclared, isLoaded: isDeclared || this.isComplete(namespace) !== false };
  }

  /** The namespace of element names without a prefix in the `xpath` of an xs:selector or xs:field. */
  xpathNamespaceOf(path: Element): string {
    return this.definitions.xpathNamespaceOf(path);
  }

  /**
   * The type that an xsi:type names, and why it may not take the place of the declared one. The type is undefined when
   * the schema does not have it.
   */
  substituteType(
    qname: string,
    node: Element,
    declared: Type,
    blocked: string[],
  ): { type: Type; fault?: "blocked" | "underived" } {
    const { definitions } = this;
    const type = definitions.typeNamed(qname, node);
    if (type === undefined) return { type };
    const isDerived = isDerivedFrom(type, declared, definitions);
    // A blocked derivation is reported as such, also when the type does not derive from the declared one
    if (!isDerivedFrom(type, isDerived ? declared : "xs:anyType", definitions, blocked))
      return { type, fault: "blocked" };
    return isDerived ? { type } : { type, fault: "underived" };
  }

  /** What an xs:element declares, or the one that it refers to; undefined when that is not loaded. */
  private declarationOf(node: Element): ElementDeclaration | undefined {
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
        block: this.definitions.blockedBy(element),
        alternatives: this.alternatives.of(element),
        constraints: this.definitions.constraintsOf(element),
      }))
    );
  }

  /** Whether an xs:element or xs:any in a content model accepts the child at an index, also by its substitution group. */
  acceptsIn(model: ContentModel, children: Element[]): (leaf: Particle, index: number) => boolean {
    const keys = children.map(nameKey);
    return ({ kind, node }, i) =>
      kind === "any"
        ? allowsName(
            this.wildcardOf(node, model),
            children[i].namespaceURI ?? "",
            children[i].localName,
          )
        : this.substitutions.matchesOf(node).has(keys[i]);
  }

  /**
   * The type that the content of a type, or else that of its base, declares for elements with the name of this one
   * (Structures 1.1, 3.4.4.1). Undefined when there is none, when it is not loaded, and in 1.0, which has no such rule.
   */
  localTypeOf(type: Type, element: Element): Type {
    return this.definitions.xsdVersion === "1.1"
      ? this.localTypesIn(type).get(nameKey(element))
      : undefined;
  }

  private localTypesIn(type: Type): Map<string, Type> {
    return remembered(this.localTypes, type, () => {
      const { model } = this.definitionOf(type);
      const matches = (model ? elementsIn(model) : []).flatMap((element) => [
        ...this.substitutions.matchesOf(element),
      ]);
      const base = this.definitions.baseOf(type);
      const inherited = base === undefined ? [] : this.localTypesIn(base);
      return new Map<string, Type>([
        ...inherited,
        ...matches.map(([name, match]): [string, Type] => [name, match.type]),
      ]);
    });
  }

  /** Whether `type` may stand where `declared` is expected, however it derives from it. */
  isSubstitutable(type: Type, declared: Type): boolean {
    return isDerivedFrom(type, declared, this.definitions);
  }

  /** Whether an element is in the substitution group of an xs:element, but `block` keeps it out. */
  isBlocked({ kind, node }: Particle, element: Element): boolean {
    return kind === "element" && this.substitutions.blockedOf(node).has(nameKey(element));
  }

  /** The declaration of an element that an xs:element accepts: its own, or that of the member of its group. */
  matchedBy({ node }: Particle, element: Element): ElementDeclaration | undefined {
    const match = this.substitutions.matchesOf(node).get(nameKey(element));
    return match && this.declarationOf(match.node);
  }

  /** Which elements an xs:any accepts in a content model. */
  private wildcardOf(any: Element, model: ContentModel): NameConstraint {
    const inModel = remembered(this.wildcards, model, () => new Map<Element, NameConstraint>());
    return remembered(inModel, any, () => {
      const isSibling: NameTest = (namespace, localName) =>
        elementsIn(model).some((element) =>
          this.substitutions.matchesOf(element).has(`${namespace} ${localName}`),
        );
      return wildcardConstraintOf(any, model, this.definitions, isSibling);
    });
  }

  definitionOf(type: Type): TypeDefinition {
    return remembered(this.types, type, () => {
      const model = contentModelOf(type, this.definitions);
      const { uses, wildcard, isKnown: hasAll } = this.attributeUses.attributesOf(type);
      const isKnown = !model || isLoaded(model);
      return {
        type,
        isAbstract: typeof type === "object" && isTrue(type, "abstract"),
        content: isKnown ? contentOf(type, this.definitions)?.kind : undefined,
        simpleType: this.simpleTypes.typeOf(type),
        model,
        attributes: {
          uses: new Map([...uses].map(([key, use]) => [key, this.attributeOf(use)])),
          wildcard,
          isKnown: hasAll,
        },
        assertions: this.assertions.ofType(type),
      };
    });
  }

  private attributeOf(node: Element): AttributeDeclaration {
    return remembered(this.attributes, node, () => {
      const { definitions } = this;
      const global = definitions.find("attribute", node);
      return {
        name: localNameOf(node),
        isRequired: isRequired(node),
        isInheritable: isInheritable(node, definitions),
        default: node.getAttribute("default") ?? global?.getAttribute("default") ?? undefined,
        fixed: fixedValueOf(node, definitions),
        simpleType: this.simpleTypes.typeOf(definitions.typeOf(node)),
      };
    });
  }
}
