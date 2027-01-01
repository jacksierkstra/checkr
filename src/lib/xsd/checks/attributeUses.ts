import { ValidationError } from "@lib/types/validation.js";
import {
  Definitions,
  Type,
  childrenOf,
  derivationOf,
  isTrue,
  localNameOf,
  tokensOf,
} from "@lib/xsd/checks/definitions.js";
import { isDerivedFrom } from "@lib/xsd/checks/derivation.js";
import { comparedPart, constraintOf } from "@lib/xsd/checks/exclusions.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { keepsFixedValue } from "@lib/xsd/checks/fixedValues.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import {
  AttributeWildcard,
  PROCESS_STRENGTH,
  ProcessContents,
  allowsAttribute,
  extendWildcard,
  hasNoIntersection,
  hasNoUnion,
  intersectWildcards,
  isWithin,
} from "@lib/xsd/utils/attributeWildcard.js";

/** The attributes of a type or attribute group (Structures 1.0, 3.4.2). */
export interface Attributes {
  /** The xs:attribute nodes by namespace and name; one that is declared twice is there once. */
  uses: Map<string, Element>;
  /** The names that a restriction leaves out. */
  prohibited: Set<string>;
  wildcard: AttributeWildcard;
  /** False when a part of it is not loaded. */
  isKnown: boolean;
}

export const isRequired = (use: Element): boolean => tokensOf(use, "use")[0] === "required";

/** Whether elements below see the attribute in an xs:alternative. What a reference says goes before the declaration. */
export const isInheritable = (use: Element, definitions: Definitions): boolean => {
  const declaration = use.hasAttribute("inheritable") ? use : definitions.find("attribute", use);
  return declaration !== undefined && isTrue(declaration, "inheritable");
};

const wildcardOf = (node: Element, definitions: Definitions): AttributeWildcard => ({
  allowAnyAttribute: true,
  anyAttributeProcessContents: (tokensOf(node, "processContents")[0] ??
    "strict") as ProcessContents,
  constraint: constraintOf(node, definitions),
});

const processedAs = ({ anyAttributeProcessContents = "strict" }: AttributeWildcard): number =>
  PROCESS_STRENGTH[anyAttributeProcessContents];

/** Finds the attributes of each type, and reports what is wrong with those that it read. */
export class AttributeUses {
  /** One error for each node: a type can get the same attribute in more than one way. */
  readonly errors = new Map<Element, ValidationError>();
  private known = new Map<Element, Attributes>();

  constructor(
    private definitions: Definitions,
    private simpleTypes: SimpleTypes,
  ) {}

  attributesOf(owner: Type): Attributes {
    if (typeof owner !== "object" || owner.localName === "simpleType") {
      const wildcard: AttributeWildcard =
        owner === "xs:anyType"
          ? { allowAnyAttribute: true, anyAttributeProcessContents: "lax" }
          : {};
      return { uses: new Map(), prohibited: new Set(), wildcard, isKnown: owner !== undefined };
    }
    let attributes = this.known.get(owner);
    if (!attributes) {
      const derivation = owner.localName === "complexType" ? derivationOf(owner) : undefined;
      attributes = this.declaredIn(derivation ?? owner, owner);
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

  /** An attribute group that replaces another one gets nothing from it (Structures 1.0, 4.2.2, 7.2.2). */
  checkRedefinition(group: Element, original: Element): void {
    const [own, base] = [group, original].map((node) => this.attributesOf(node));
    this.checkRestriction(group, own, base);
    for (const [key, use] of base.uses)
      if (own.isKnown && isRequired(use) && !own.uses.has(key))
        this.report(group, `must keep the required ${tagOf(use)}`, localNameOf(use));
  }

  private report(node: Element, reason: string, actual: string): void {
    this.errors.set(node, invalid(`${tagOf(node)} ${reason}.`, actual));
  }

  /** Whether it is an xs:ID of which a type can only have one. In 1.1 there can be more. */
  private isSingleId(use: Element): boolean {
    const type = this.simpleTypes.typeOf(this.definitions.typeOf(use));
    return type?.builtin === "xs:ID" && type.xsdVersion === "1.0";
  }

  /** Adds attributes to those of `target`, and reports the ones that cannot be there together. */
  private add(target: Attributes, uses: Iterable<[string, Element]>): void {
    for (const [key, use] of uses) {
      const name = localNameOf(use);
      const other = target.uses.get(key);
      if (other && other !== use) this.report(use, "is declared twice in one type or group", name);
      if (
        this.isSingleId(use) &&
        [...target.uses].some(([otherKey, node]) => otherKey !== key && this.isSingleId(node))
      )
        this.report(use, "is a second xs:ID in one type or group", name);
      target.uses.set(key, use);
    }
  }

  /**
   * What a node declares, with the attribute groups expanded; undefined stands for a group that is not loaded. Each group
   * is there once, so in 1.1 one may contain itself (Structures 1.1, 3.6.2.2). An xs:anyAttribute goes before those of groups.
   */
  private declarationsIn(holder: Element, seen: Set<Element>): (Element | undefined)[] {
    const isWildcard = ({ localName }: Element) => localName === "anyAttribute";
    const children = childrenOf(holder);
    const others = children.filter((child) => !isWildcard(child));
    return [
      ...children.filter(isWildcard),
      ...others.flatMap((child) =>
        child.localName === "attributeGroup" ? this.expand(child, "ref", seen) : [child],
      ),
    ];
  }

  /** What the attribute group that an attribute of a node names declares, unless it was seen before. */
  private expand(node: Element, attribute: string, seen: Set<Element>): (Element | undefined)[] {
    const group = this.definitions.find("attributeGroup", node, attribute);
    if (!group) return [undefined];
    if (seen.has(group)) return [];
    seen.add(group);
    return this.declarationsIn(group, seen);
  }

  /** Whether a type has the attribute group in the `defaultAttributes` of the schema (Structures 1.1, 3.4.2.4). */
  private hasDefaults(owner: Element): boolean {
    const choice = "defaultAttributesApply";
    return (
      owner.localName === "complexType" &&
      this.definitions.rootOf(owner).hasAttribute("defaultAttributes") &&
      (!owner.hasAttribute(choice) || isTrue(owner, choice))
    );
  }

  /** What a type or attribute group declares itself, in `holder`. */
  private declaredIn(holder: Element, owner: Element): Attributes {
    const seen = new Set([owner]);
    const nodes = this.declarationsIn(holder, seen);
    if (this.hasDefaults(owner))
      nodes.push(...this.expand(this.definitions.rootOf(owner), "defaultAttributes", seen));

    const result: Attributes = {
      uses: new Map(),
      prohibited: new Set(),
      wildcard: {},
      isKnown: !nodes.includes(undefined),
    };
    const wildcards: AttributeWildcard[] = [];
    for (const node of nodes) {
      if (node?.localName === "anyAttribute") wildcards.push(wildcardOf(node, this.definitions));
      if (node?.localName !== "attribute") continue;
      const key = `${this.definitions.namespaceOf(node)} ${localNameOf(node)}`;
      if (tokensOf(node, "use")[0] !== "prohibited") this.add(result, [[key, node]]);
      else if (node.parentNode === holder) result.prohibited.add(key); // In a group it says nothing
    }
    if (this.definitions.xsdVersion === "1.0" && hasNoIntersection(wildcards))
      this.report(holder, "has several xs:anyAttribute that cannot be combined", "anyAttribute");
    result.wildcard = intersectWildcards(wildcards);
    return result;
  }

  private inherit(baseType: Type, derivation: Element, own: Attributes): Attributes {
    const base = this.attributesOf(baseType);
    const isKnown = own.isKnown && base.isKnown;
    if (derivation.localName === "extension") {
      const all = { ...own, uses: new Map(base.uses), isKnown };
      this.add(all, own.uses);
      if (this.definitions.xsdVersion === "1.0" && hasNoUnion(own.wildcard, base.wildcard))
        this.report(
          derivation,
          "has an xs:anyAttribute that cannot be combined with that of its base",
          "anyAttribute",
        );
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
    const [constraint, allowed] = [own, base].map(({ wildcard }) =>
      comparedPart(wildcard.constraint, this.definitions),
    );
    const isNarrower =
      base.wildcard.allowAnyAttribute &&
      isWithin(constraint, allowed) &&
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
      const namespace = this.definitions.namespaceOf(use);
      const isAllowed = allowsAttribute(base.wildcard, namespace, localNameOf(use));
      return isAllowed || !base.isKnown ? undefined : "is not an attribute of the base type";
    }
    if (isRequired(replaced) && !isRequired(use)) return "must be required, as in the base type";
    const [own, other] = [use, replaced].map((node) => isInheritable(node, this.definitions));
    if (own !== other) return 'must have the "inheritable" of the base type';
    const [type, baseType] = [use, replaced].map((node) => this.definitions.typeOf(node));
    if (!isDerivedFrom(type, baseType, this.definitions))
      return "has a type that does not derive from that in the base type";
    return this.keepsFixedValue(use, replaced)
      ? undefined
      : "must have the fixed value of the base type";
  }

  private keepsFixedValue(use: Element, original: Element): boolean {
    return keepsFixedValue(use, original, this.definitions, this.simpleTypes);
  }
}

/** Reports attributes that a type has twice, and those that a restriction may not have. Needs valid fixed values. */
export const checkAttributes = (
  { nodes, documents }: Definitions,
  attributeUses: AttributeUses,
): ValidationError[] => {
  for (const node of nodes) {
    if (node.localName === "attribute") attributeUses.checkReference(node);
    else if (/^(complexType|attributeGroup)$/.test(node.localName))
      attributeUses.attributesOf(node);
  }
  for (const [node, original] of documents.redefinitions.restricted)
    if (node.localName === "attributeGroup") attributeUses.checkRedefinition(node, original);
  return [...attributeUses.errors.values()];
};
