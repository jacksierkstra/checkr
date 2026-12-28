import { ValidationError } from "@lib/types/validation.js";
import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { isSame } from "@lib/xsd/checks/simpleType.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import {
  AttributeWildcard,
  extendWildcard,
  includesNamespace,
  intersectWildcards,
  isWithin,
  namespaceConstraintOf,
} from "@lib/xsd/utils/attributeWildcard.js";

/** The attributes of a type or attribute group (Structures 1.0, 3.4.2). */
interface Attributes {
  /** The xs:attribute nodes by namespace and name; one that is declared twice is there once. */
  uses: Map<string, Element>;
  /** The names that a restriction leaves out. */
  prohibited: Set<string>;
  wildcard: AttributeWildcard;
  /** False when a part of it is not loaded. */
  isKnown: boolean;
}

const STRENGTH = { skip: 0, lax: 1, strict: 2 };

const isRequired = (use: Element): boolean => tokensOf(use, "use")[0] === "required";

const wildcardOf = (node: Element): AttributeWildcard => ({
  allowAnyAttribute: true,
  anyAttributeProcessContents: (tokensOf(node, "processContents")[0] ??
    "strict") as keyof typeof STRENGTH,
  anyAttributeNamespace: namespaceConstraintOf(node),
});

const localNameOf = (use: Element): string =>
  (tokensOf(use, "name")[0] ?? tokensOf(use, "ref")[0]).replace(/^.*:/, "");

const processedAs = ({ anyAttributeProcessContents = "strict" }: AttributeWildcard): number =>
  STRENGTH[anyAttributeProcessContents];

class AttributeChecker {
  /** One error for each node: a type can get the same attribute in more than one way. */
  readonly errors = new Map<Element, ValidationError>();
  private known = new Map<Element, Attributes>();

  constructor(
    private definitions: Definitions,
    private simpleTypes: SimpleTypes,
  ) {}

  attributesOf(owner: Type): Attributes {
    if (typeof owner !== "object" || owner.localName === "simpleType") {
      const wildcard = owner === "xs:anyType" ? { allowAnyAttribute: true } : {};
      return { uses: new Map(), prohibited: new Set(), wildcard, isKnown: owner !== undefined };
    }
    let attributes = this.known.get(owner);
    if (!attributes) {
      const derivation = owner.localName === "complexType" ? derivationOf(owner) : undefined;
      attributes = this.declaredIn(derivation ?? owner);
      if (derivation)
        attributes = this.inherit(this.definitions.baseOf(owner), derivation, attributes);
      this.known.set(owner, attributes);
    }
    return attributes;
  }

  /** A fixed value stays the same where the attribute is referred to (Structures 1.0, 3.5.6). */
  checkReference(use: Element): void {
    const declaration = this.definitions.find("attribute", use);
    if (declaration && !this.keepsFixedValue(use, declaration))
      this.report(
        use,
        "must have the fixed value of what it refers to",
        use.getAttribute("fixed") ?? use.getAttribute("default") ?? "",
      );
  }

  private report(node: Element, reason: string, actual: string): void {
    this.errors.set(node, invalid(`${tagOf(node)} ${reason}.`, actual));
  }

  private isId(use: Element): boolean {
    return this.simpleTypes.typeOf(this.definitions.typeOf(use))?.builtin === "xs:ID";
  }

  /** Adds attributes to those of `target`, and reports the ones that cannot be there together. */
  private add(target: Attributes, uses: Iterable<[string, Element]>): void {
    for (const [key, use] of uses) {
      const name = localNameOf(use);
      const other = target.uses.get(key);
      if (other && other !== use) this.report(use, "is declared twice in one type or group", name);
      if (
        this.isId(use) &&
        [...target.uses].some(([otherKey, node]) => otherKey !== key && this.isId(node))
      )
        this.report(use, "is a second xs:ID in one type or group", name);
      target.uses.set(key, use);
    }
  }

  /** What the children of a node declare, with the attribute groups expanded. */
  private declaredIn(holder: Element): Attributes {
    const result: Attributes = {
      uses: new Map(),
      prohibited: new Set(),
      wildcard: {},
      isKnown: true,
    };
    const wildcards: AttributeWildcard[] = [];
    for (const child of childrenOf(holder)) {
      if (child.localName === "attribute") {
        const key = `${this.definitions.namespaceOf(child)} ${localNameOf(child)}`;
        if (tokensOf(child, "use")[0] === "prohibited") result.prohibited.add(key);
        else this.add(result, [[key, child]]);
      } else if (child.localName === "anyAttribute") {
        wildcards.unshift(wildcardOf(child)); // Its processContents wins from that of a group
      } else if (child.localName === "attributeGroup") {
        const group = this.attributesOf(this.definitions.find("attributeGroup", child));
        this.add(result, group.uses);
        if (group.wildcard.allowAnyAttribute !== undefined) wildcards.push(group.wildcard);
        result.isKnown &&= group.isKnown;
      }
    }
    result.wildcard = intersectWildcards(wildcards);
    return result;
  }

  private inherit(baseType: Type, derivation: Element, own: Attributes): Attributes {
    const base = this.attributesOf(baseType);
    const isKnown = own.isKnown && base.isKnown;
    if (derivation.localName === "extension") {
      const all = { ...own, uses: new Map(base.uses), isKnown };
      this.add(all, own.uses);
      return { ...all, wildcard: extendWildcard(own.wildcard, base.wildcard) };
    }
    if (baseType !== "xs:anyType") this.checkRestriction(derivation, own, base);
    const kept = [...base.uses].filter(([key]) => !own.prohibited.has(key));
    return { ...own, uses: new Map([...kept, ...own.uses]), isKnown };
  }

  /** Structures 1.0, 3.4.6: Derivation Valid (Restriction, Complex), 2 to 4. */
  private checkRestriction(derivation: Element, own: Attributes, base: Attributes): void {
    for (const [key, use] of own.uses) {
      const fault = this.useFault(use, base.uses.get(key), base);
      if (fault) this.report(use, fault, localNameOf(use));
    }
    for (const key of own.prohibited) {
      const removed = base.uses.get(key);
      if (removed && isRequired(removed))
        this.report(derivation, `must keep the required ${tagOf(removed)}`, localNameOf(removed));
    }
    if (!own.wildcard.allowAnyAttribute || !base.isKnown) return;
    const isNarrower =
      base.wildcard.allowAnyAttribute &&
      isWithin(own.wildcard, base.wildcard, this.definitions.targetNamespace) &&
      processedAs(own.wildcard) >= processedAs(base.wildcard);
    if (!isNarrower)
      this.report(
        derivation,
        "has an xs:anyAttribute that allows more than its base",
        "anyAttribute",
      );
  }

  /** Why a restriction may not have an attribute; `replaced` is the one of the base with its name. */
  private useFault(use: Element, replaced: Element | undefined, base: Attributes) {
    if (!replaced) {
      const { allowAnyAttribute, anyAttributeNamespace } = base.wildcard;
      const isAllowed =
        allowAnyAttribute &&
        includesNamespace(anyAttributeNamespace, this.definitions.namespaceOf(use));
      return isAllowed || !base.isKnown ? undefined : "is not an attribute of the base type";
    }
    if (isRequired(replaced) && !isRequired(use)) return "must be required, as in the base type";
    const [type, baseType] = [use, replaced].map((node) => this.definitions.typeOf(node));
    if (!isDerivedFrom(type, baseType, this.definitions))
      return "has a type that does not derive from that in the base type";
    return this.keepsFixedValue(use, replaced)
      ? undefined
      : "must have the fixed value of the base type";
  }

  /** The fixed value of an attribute, or else of the global one that it refers to. */
  private fixedValueOf(use: Element): string | undefined {
    const declaration = use.hasAttribute("default")
      ? undefined
      : this.definitions.find("attribute", use);
    return (use.getAttributeNode("fixed") ?? declaration?.getAttributeNode("fixed"))?.value;
  }

  private keepsFixedValue(use: Element, original: Element): boolean {
    const [own, fixed] = [use, original].map((node) => this.fixedValueOf(node));
    if (fixed === undefined) return true;
    const type = this.simpleTypes.typeOf(this.definitions.typeOf(original));
    return own !== undefined && (!type || isSame(type, own, fixed));
  }
}

/** Reports attributes that a type has twice, and those that a restriction may not have. Needs valid fixed values. */
export const checkAttributes = (
  definitions: Definitions,
  simpleTypes: SimpleTypes,
): ValidationError[] => {
  const checker = new AttributeChecker(definitions, simpleTypes);
  for (const node of definitions.nodes) {
    if (node.localName === "attribute") checker.checkReference(node);
    else if (/^(complexType|attributeGroup)$/.test(node.localName)) checker.attributesOf(node);
  }
  return [...checker.errors.values()];
};
