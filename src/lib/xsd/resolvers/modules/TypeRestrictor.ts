import { XSDAttribute, XSDElement } from "@lib/types/xsd.js";
import { declaredFields, facetFields, simpleTypeFields } from "./declaredFields.js";
import {
  ITypeRestrictor,
  ITypeRegistry,
  IResolutionCache,
  IElementResolver,
  IGroupResolver,
} from "./interfaces.js";

/**
 * An attribute without a type is parsed as xs:string. In a restriction, the type of the base attribute
 * still applies: a valid restriction cannot widen it.
 */
const withBaseType = (attr: XSDAttribute, base?: XSDAttribute): XSDAttribute =>
  base && attr.type === "xs:string"
    ? {
        ...attr,
        type: base.type,
        ...simpleTypeFields(base),
        ...facetFields(attr),
      }
    : attr;

/**
 * Handles resolution of type restrictions
 */
export class TypeRestrictor implements ITypeRestrictor {
  /**
   * Creates a new type restrictor
   * @param registry The type registry for type lookups
   * @param cache The resolution cache
   * @param elementResolver The element resolver for nested resolution
   * @param groupResolver Optional resolver for the attribute groups of a restriction
   */
  constructor(
    private registry: ITypeRegistry,
    private cache: IResolutionCache,
    private elementResolver: IElementResolver,
    private groupResolver?: IGroupResolver,
  ) {}

  /**
   * Resolves an element with a restriction definition
   * @param element The element with a restriction to process
   * @returns The element with restriction resolved
   */
  resolveRestriction(element: XSDElement): XSDElement {
    if (!element.restriction) {
      return element;
    }

    const baseTypeName = element.restriction.base;

    // xs:anyType is the XSD ur-type — restriction is always valid; apply facets and content directly
    if (baseTypeName === "xs:anyType") {
      const result: XSDElement = { ...element };
      Object.assign(result, facetFields(element.restriction));
      if (element.restriction.children !== undefined)
        result.children = element.restriction.children;
      if (element.restriction.choices !== undefined) result.choices = element.restriction.choices;
      if (element.restriction.wildcards !== undefined)
        result.wildcards = element.restriction.wildcards;
      if (element.restriction.attributes !== undefined)
        result.attributes = element.restriction.attributes;
      result.restriction = undefined;
      return result;
    }

    const baseTypeDef = this.registry.getTypeDefinition(baseTypeName);

    if (this.blocksRestriction(baseTypeDef?.final)) {
      return {
        ...element,
        derivationBlocked: "restriction",
        restriction: undefined,
      };
    }

    if (!baseTypeDef) {
      // Base type not found, apply restriction facets directly
      const resultOnError = { ...element };
      Object.assign(resultOnError, facetFields(element.restriction));
      resultOnError.measuredAs = baseTypeName;
      resultOnError.restriction = undefined;
      return resultOnError;
    }

    // Check if this base type is already in the cache
    const cacheKey = this.cache.generateKey(baseTypeName);
    let resolvedBaseElement: XSDElement;

    const cachedDef = this.cache.get(cacheKey);
    if (cachedDef) {
      resolvedBaseElement = cachedDef;
    } else {
      // Store it unresolved first, so that a type that contains itself is recognised
      this.cache.set(cacheKey, baseTypeDef);
      resolvedBaseElement = this.elementResolver.resolveElement({ ...baseTypeDef });
      // Cache it for future use
      this.cache.set(cacheKey, resolvedBaseElement);
    }

    // Start with resolved base and apply restriction facets
    const result = { ...resolvedBaseElement };
    Object.assign(result, facetFields(element.restriction));

    // If the restriction defines its own content model, it replaces the base's
    const { children, choices, wildcards } = element.restriction;
    if (children ?? choices ?? wildcards) {
      result.children = children;
      result.choices = choices;
      result.wildcards = wildcards;
    }
    if (element.restriction!.attributes !== undefined) {
      result.attributes = this.restrictAttributes(
        result.attributes,
        element.restriction!.attributes,
      );
    }

    return {
      ...result,
      ...declaredFields(element),
      // The wildcard of the base is not inherited (Structures 1.0, 3.4.2)
      allowAnyAttribute:
        element.allowAnyAttribute ?? (result.allowAnyAttribute === undefined ? undefined : false),
      anyAttributeProcessContents: element.anyAttributeProcessContents,
      anyAttributeNamespace: element.anyAttributeNamespace,
      name: element.name,
      namespace: element.namespace,
      minOccurs: element.minOccurs,
      maxOccurs: element.maxOccurs,
      type: resolvedBaseElement.type,
      // xs:simpleContent may restrict a mixed complex type
      complexContent: element.complexContent,
      extension: undefined, // Clear processing flags
      restriction: undefined,
      abstract: element.abstract !== undefined ? element.abstract : resolvedBaseElement.abstract,
    };
  }

  /**
   * The base attributes, with those the restriction declares in place of their namesakes (Structures 1.0,
   * 3.4.2). A prohibited one stays in the list, because the validator rejects it by name.
   */
  private restrictAttributes(base: XSDAttribute[] = [], declared: XSDAttribute[]): XSDAttribute[] {
    // A group has to be expanded first: its attributes replace those of the base too
    const expanded = this.groupResolver?.resolveGroups({ name: "", attributes: declared });
    const byName = new Map(base.map((attr) => [attr.name, attr]));
    for (const attr of expanded?.attributes ?? declared) {
      // A group without attributes stays a reference, which must not hide an attribute with its name
      if (attr.attributeGroupRef && byName.has(attr.name)) continue;
      byName.set(attr.name, withBaseType(attr, byName.get(attr.name)));
    }
    return [...byName.values()];
  }

  private blocksRestriction(final?: string): boolean {
    if (!final) return false;
    const tokens = final.split(/\s+/).filter(Boolean);
    return tokens.includes("#all") || tokens.includes("restriction");
  }
}
