import { XSDElement, XSDChoice } from "@lib/types/xsd.js";
import {
  IElementResolver,
  ITypeResolver,
  ITypeExtender,
  ITypeRestrictor,
  IRefResolver,
  IGroupResolver,
} from "./interfaces.js";

/**
 * Core resolver that orchestrates the complete element resolution process
 */
export class ElementResolver implements IElementResolver {
  private inProgress = new Set<XSDElement>();
  /** How many extensions and restrictions the current element is in, itself included */
  private derivations = 0;

  /**
   * Creates a new element resolver
   * @param typeResolver The type resolver for type references
   * @param typeExtender The type extender for extensions
   * @param typeRestrictor The type restrictor for restrictions
   * @param refResolver Optional resolver for xs:element ref= placeholders
   */
  constructor(
    private typeResolver: ITypeResolver,
    private typeExtender: ITypeExtender,
    private typeRestrictor: ITypeRestrictor,
    private refResolver?: IRefResolver,
    private groupResolver?: IGroupResolver,
  ) {}

  /**
   * Resolves a single element definition including all of its sub-components
   * @param element The element to resolve
   * @returns The fully resolved element
   */
  resolveElement(element: XSDElement): XSDElement {
    const derived = element.extension || element.restriction ? 1 : 0;
    this.derivations += derived;
    const resolved = this.resolveParts(element);
    this.derivations -= derived;
    return resolved;
  }

  private resolveParts(element: XSDElement): XSDElement {
    let resolvedElement = this.resolveOwn(element);

    // Store original children (needed for a special edge case)
    const originalChildren = resolvedElement.children ? [...resolvedElement.children] : [];

    // Process type reference first (only if no extension/restriction)
    if (resolvedElement.type && !resolvedElement.extension && !resolvedElement.restriction) {
      resolvedElement = this.typeResolver.resolveTypeReference(resolvedElement);
    }

    // Then process extension or restriction
    if (resolvedElement.extension) {
      resolvedElement = this.typeExtender.resolveExtension(resolvedElement);

      // SPECIAL HANDLING: If the extension replaced children and the original had children with type references,
      // we need to process those type references even though they won't be in the final result
      if (originalChildren.length > 0) {
        for (const child of originalChildren) {
          if (child.type) {
            // We call the resolver but DON'T add the result back to the element
            this.typeResolver.resolveTypeReference({ ...child });
          }
        }
      }
    } else if (resolvedElement.restriction) {
      resolvedElement = this.typeRestrictor.resolveRestriction(resolvedElement);
    }

    if (this.groupResolver) {
      resolvedElement = this.groupResolver.resolveGroups(resolvedElement);
    }

    // Resolve xs:attribute ref= placeholders and the named types of this element's attributes
    if (resolvedElement.attributes) {
      resolvedElement = {
        ...resolvedElement,
        attributes: resolvedElement.attributes.map((attr) => {
          const declared =
            attr.ref && this.refResolver?.resolveAttributeRef(attr.ref, attr.use, attr.fixed);
          return this.typeResolver.resolveAttributeType(declared || attr);
        }),
      };
    }

    // Now recursively resolve children
    if (resolvedElement.children && resolvedElement.children.length > 0) {
      resolvedElement = {
        ...resolvedElement,
        children: resolvedElement.children.map((child) => this.resolveNested(child)),
      };
    }

    // And recursively resolve choices
    if (resolvedElement.choices && resolvedElement.choices.length > 0) {
      resolvedElement = {
        ...resolvedElement,
        choices: resolvedElement.choices.map((choice: XSDChoice) => ({
          ...choice,
          elements: choice.elements.map((element) => this.resolveNested(element)),
        })),
      };
    }

    return resolvedElement;
  }

  /** The element that a ref= names, or a copy of the element itself, with its whole attribute wildcard. */
  private resolveOwn(element: XSDElement): XSDElement {
    const { ref, minOccurs, maxOccurs } = element;
    const referenced = ref && this.refResolver?.resolveElementRef(ref, minOccurs, maxOccurs);
    const own = { ...(referenced || element), optionalAll: element.optionalAll };
    // Before a base type is merged in: its attribute groups do not narrow this wildcard
    return this.groupResolver?.resolveAttributeWildcard(own) ?? own;
  }

  /**
   * Resolves a nested declaration. Inside a derived type, one that contains itself is not checked
   * from there on. Outside of one it still overflows the stack, which rejects the schema.
   */
  private resolveNested(child: XSDElement): XSDElement {
    if (this.derivations > 0 && this.inProgress.has(child)) {
      const { name, namespace, form, inAll, optionalAll, minOccurs, maxOccurs } = child;
      return {
        ...{ name, namespace, form, inAll, optionalAll, minOccurs, maxOccurs },
        ...{ mixed: true, allowAnyChild: true, allowAnyAttribute: true },
      };
    }
    this.inProgress.add(child);
    const resolved = this.resolveElement(child);
    this.inProgress.delete(child);
    return resolved;
  }

  /**
   * Resolves all elements in a schema and returns the result
   * @returns Array of resolved top-level elements
   */
  resolve(): XSDElement[] {
    throw new Error("Method not implemented in base class.");
  }

  /**
   * Resolves a single element provided by the caller
   * @param el The element to resolve
   * @returns The fully resolved element
   */
  execute(_el: XSDElement): XSDElement {
    throw new Error("Method not implemented in base class.");
  }
}
