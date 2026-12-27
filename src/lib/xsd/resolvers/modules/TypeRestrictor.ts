import { XSDElement } from "@lib/types/xsd.js";
import { declaredFields, facetFields } from "./declaredFields.js";
import { builtinBase } from "@lib/xsd/utils/builtinBase.js";
import {
  ITypeRestrictor,
  ITypeRegistry,
  IResolutionCache,
  IElementResolver,
} from "./interfaces.js";

/**
 * Handles resolution of type restrictions
 */
export class TypeRestrictor implements ITypeRestrictor {
  /**
   * Creates a new type restrictor
   * @param registry The type registry for type lookups
   * @param cache The resolution cache
   * @param elementResolver The element resolver for nested resolution
   */
  constructor(
    private registry: ITypeRegistry,
    private cache: IResolutionCache,
    private elementResolver: IElementResolver,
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
      resultOnError.measuredAs = builtinBase(baseTypeName, {});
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
    if (element.restriction!.children !== undefined) {
      result.children = element.restriction!.children;
    }
    if (element.restriction!.choices !== undefined) {
      result.choices = element.restriction!.choices;
    }
    // Merge attributes:
    // - For simpleContent restriction: inherit base attrs + override/add from restriction
    // - For complexContent restriction: restriction replaces base attrs (spec §3.4.6)
    const baseAttrs = result.attributes || [];
    const restrictionAttrs = element.restriction!.attributes;
    if (restrictionAttrs !== undefined) {
      if (element.restriction!.simpleContent) {
        // simpleContent: inherit base attrs not in restriction, apply restriction attrs (minus prohibited)
        const overrideMap = new Map(restrictionAttrs.map((a) => [a.name, a]));
        const inherited = baseAttrs.filter((a) => !overrideMap.has(a.name));
        const overrides = restrictionAttrs.filter((a) => a.use !== "prohibited");
        result.attributes = [...inherited, ...overrides];
        if (result.attributes.length === 0) result.attributes = undefined;
      } else {
        // complexContent: restriction explicitly replaces base attrs
        result.attributes = restrictionAttrs;
      }
    }

    return {
      ...result,
      ...declaredFields(element),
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

  private blocksRestriction(final?: string): boolean {
    if (!final) return false;
    const tokens = final.split(/\s+/).filter(Boolean);
    return tokens.includes("#all") || tokens.includes("restriction");
  }
}
