import { XSDElement, XSDExtension } from "@lib/types/xsd.js";
import { extendWildcard } from "@lib/xsd/utils/attributeWildcard.js";
import { declaredFields } from "./declaredFields.js";
import {
  ITypeExtender,
  ITypeRegistry,
  IResolutionCache,
  IPropertyMerger,
  IElementResolver,
} from "./interfaces.js";

/** The xs:any of the base and those of the extension, as a field to spread: absent without any. */
const allWildcards = (base: XSDElement, extension: XSDExtension): Partial<XSDElement> => {
  const wildcards = [...(base.wildcards ?? []), ...(extension.wildcards ?? [])];
  return wildcards.length > 0 ? { wildcards } : {};
};

/**
 * Handles resolution of type extensions
 */
export class TypeExtender implements ITypeExtender {
  /**
   * Creates a new type extender
   * @param registry The type registry for type lookups
   * @param cache The resolution cache
   * @param merger The property merger
   * @param elementResolver The element resolver for nested resolution
   */
  constructor(
    private registry: ITypeRegistry,
    private cache: IResolutionCache,
    private merger: IPropertyMerger,
    private elementResolver: IElementResolver,
  ) {}

  /**
   * Resolves an element with an extension definition
   * @param element The element with an extension to process
   * @returns The element with extension resolved
   */
  resolveExtension(element: XSDElement): XSDElement {
    if (!element.extension) {
      return element;
    }

    // Get base type information
    const baseTypeName = element.extension.base;
    const baseTypeDef = this.registry.getTypeDefinition(baseTypeName);

    if (this.blocksExtension(baseTypeDef?.final)) {
      return {
        ...element,
        derivationBlocked: "extension",
        extension: undefined,
      };
    }

    if (!baseTypeDef) {
      // Base type not found, merge extension's direct content only
      return {
        ...element,
        children: [...(element.children || []), ...(element.extension.children || [])],
        choices: [...(element.choices || []), ...(element.extension.choices || [])],
        ...allWildcards(element, element.extension),
        attributes: this.merger.mergeAttributes(element.attributes, element.extension.attributes),
        extension: undefined, // Clear the extension flag
      };
    }

    const resolvedBaseElement = this.resolveBase(baseTypeName, baseTypeDef);
    const attributes = this.merger.mergeAttributes(
      resolvedBaseElement.attributes,
      element.extension.attributes,
    );

    const wildcard = extendWildcard(element, resolvedBaseElement);

    if (element.extension.simpleContent) {
      // An inline type has no definition to look up what its value derives from
      const derivation = { base: baseTypeName, method: "extension", simpleContent: true } as const;
      return { ...element, ...wildcard, attributes, derivation, extension: undefined };
    }

    // Merge: Start with base properties, add extension properties
    return {
      ...resolvedBaseElement,
      ...declaredFields(element),
      ...(element.mixed !== undefined ? { mixed: element.mixed } : {}),
      ...wildcard,
      name: element.name,
      namespace: element.namespace,
      children: [...(resolvedBaseElement.children || []), ...(element.extension.children || [])],
      choices: [...(resolvedBaseElement.choices || []), ...(element.extension.choices || [])],
      ...allWildcards(resolvedBaseElement, element.extension),
      attributes,
      minOccurs: element.minOccurs,
      maxOccurs: element.maxOccurs,
      extension: undefined, // Clear processing flags
      restriction: undefined,
      type: resolvedBaseElement.type,
      abstract: element.abstract !== undefined ? element.abstract : undefined,
    };
  }

  private resolveBase(baseTypeName: string, baseTypeDef: XSDElement): XSDElement {
    const cacheKey = this.cache.generateKey(baseTypeName);
    const cachedDef = this.cache.get(cacheKey);
    if (cachedDef) return cachedDef;

    // Store it unresolved first, so that a type that contains itself is recognised
    this.cache.set(cacheKey, baseTypeDef);
    const resolved = this.elementResolver.resolveElement({ ...baseTypeDef });
    this.cache.set(cacheKey, resolved);
    return resolved;
  }

  private blocksExtension(final?: string): boolean {
    if (!final) return false;
    const tokens = final.split(/\s+/).filter(Boolean);
    return tokens.includes("#all") || tokens.includes("extension");
  }
}
