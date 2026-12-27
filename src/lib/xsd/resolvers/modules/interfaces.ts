import { XSDElement, XSDAttribute } from "@lib/types/xsd.js";

/**
 * Interface for type registries that manage schema type definitions
 */
export interface ITypeRegistry {
  /**
   * Retrieves a type definition by its qualified name
   * @param typeName The qualified name of the type (may include prefix)
   * @param contextNamespace Optional namespace context for resolution
   * @returns The found type definition or undefined if not found
   */
  getTypeDefinition(typeName: string, contextNamespace?: string): XSDElement | undefined;

  /**
   * Whether the schema itself declares a type with this name; elements and built-in types do not count
   * @param typeName The qualified name of the type (may include prefix)
   */
  hasType(typeName: string): boolean;

  /**
   * Parses a qualified name into its prefix and local parts
   * @param qname The qualified name to parse
   * @returns Object containing the prefix (if any) and local name
   */
  parseQName(qname: string): { prefix: string | undefined; localName: string };

  /**
   * Resolves a namespace prefix to its full URI
   * @param prefix The prefix to resolve
   * @returns The namespace URI or undefined if not found
   */
  resolveNamespacePrefix(prefix: string): string | undefined;
}

/**
 * Interface for caches that store resolved type definitions
 */
export interface IResolutionCache {
  /**
   * Retrieves a cached type definition
   * @param key The cache key
   * @returns The cached type definition or undefined if not in cache
   */
  get(key: string): XSDElement | undefined;

  /**
   * Stores a type definition in the cache
   * @param key The cache key
   * @param value The type definition to cache
   */
  set(key: string, value: XSDElement): void;

  /**
   * Clears all cached entries
   */
  clear(): void;

  /**
   * Generates a normalized cache key for a type reference
   * @param typeQName The type qualified name
   * @returns A normalized cache key
   */
  generateKey(typeQName: string): string;
}

/**
 * Interface for resolvers that process type references
 */
export interface ITypeResolver {
  /**
   * Resolves an element's type reference
   * @param element The element with a type reference to resolve
   * @returns The element with resolved type information
   */
  resolveTypeReference(element: XSDElement): XSDElement;

  /**
   * Resolves an attribute's named simple type
   * @param attribute The attribute to resolve
   * @returns The attribute with the facets and the built-in base of its type
   */
  resolveAttributeType(attribute: XSDAttribute): XSDAttribute;
}

/**
 * Interface for extensions that handle type extension processing
 */
export interface ITypeExtender {
  /**
   * Resolves an element with an extension definition
   * @param element The element with an extension to process
   * @returns The element with extension resolved
   */
  resolveExtension(element: XSDElement): XSDElement;
}

/**
 * Interface for restrictors that handle type restriction processing
 */
export interface ITypeRestrictor {
  /**
   * Resolves an element with a restriction definition
   * @param element The element with a restriction to process
   * @returns The element with restriction resolved
   */
  resolveRestriction(element: XSDElement): XSDElement;
}

/**
 * Interface for property mergers that combine properties from multiple sources
 */
export interface IPropertyMerger {
  /**
   * Merges properties from a resolved type definition into an element
   * @param element The target element
   * @param typeDef The source type definition
   * @returns The element with merged properties
   */
  mergeTypeDefinition(element: XSDElement, typeDef: XSDElement): XSDElement;

  /**
   * Merges attribute collections with proper precedence
   * @param baseAttrs The base attributes
   * @param overridingAttrs The overriding attributes
   * @returns The merged attribute collection
   */
  mergeAttributes(
    baseAttrs?: XSDAttribute[],
    overridingAttrs?: XSDAttribute[],
  ): XSDAttribute[] | undefined;
}

/**
 * Interface for resolvers that handle xs:element ref= and xs:attribute ref= placeholders
 */
export interface IRefResolver {
  /**
   * Resolves an element ref placeholder to the global element definition,
   * preserving local occurrence constraints from the ref site.
   * @param ref The local name of the referenced global element
   * @param minOccurs Occurrence constraint from the ref site
   * @param maxOccurs Occurrence constraint from the ref site
   * @returns The resolved element, or undefined if the ref target is not found
   */
  resolveElementRef(
    ref: string,
    minOccurs?: number,
    maxOccurs?: number | "unbounded",
  ): XSDElement | undefined;

  /**
   * Resolves an xs:attribute ref= placeholder to the global attribute definition.
   * The ref site may override `use` and `fixed`; `form` becomes `qualified`; the rest comes from the global definition.
   * @param ref The local name of the referenced global attribute
   * @param useOverride Optional `use` value from the reference site
   * @param fixedOverride Optional `fixed` value from the reference site
   * @returns The resolved attribute, or undefined if the ref target is not found
   */
  resolveAttributeRef(
    ref: string,
    useOverride?: string,
    fixedOverride?: string,
  ): XSDAttribute | undefined;
}

/**
 * Interface for resolvers that expand xs:group and xs:attributeGroup references.
 */
export interface IGroupResolver {
  resolveGroups(element: XSDElement): XSDElement;

  /**
   * Combines the xs:anyAttribute of an element with those of the attribute groups it references.
   * Call it before a base type is merged in, whose groups do not count here.
   */
  resolveAttributeWildcard(element: XSDElement): XSDElement;
}
export interface IElementResolver {
  /**
   * Resolves a single element definition including all of its sub-components
   * @param element The element to resolve
   * @returns The fully resolved element
   */
  resolveElement(element: XSDElement): XSDElement;

  /**
   * Resolves all elements in a schema and returns the result
   * @returns Array of resolved top-level elements
   */
  resolve(): XSDElement[];

  /**
   * Resolves a single element provided by the caller
   * @param el The element to resolve
   * @returns The fully resolved element
   */
  execute(el: XSDElement): XSDElement;
}
