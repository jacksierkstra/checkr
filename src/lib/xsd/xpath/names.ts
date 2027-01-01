import { BUILTIN_TYPE_NAMES, XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { XPathStaticError } from "@lib/xsd/xpath/error.js";
import { NamePattern } from "@lib/xsd/xpath/expression.js";

export const FUNCTION_NAMESPACE = "http://www.w3.org/2005/xpath-functions";
export const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

/** What the schema gives an expression (XPath 2.0, 2.1.1). */
export interface StaticContext {
  /** The namespace of a prefix, or nothing when it is not declared. */
  namespaceOf(prefix: string): string | null | undefined;
  /** For names of elements and types without a prefix. */
  elementNamespace?: string;
  /** The names of the variables that have a value, such as `value`. */
  variables?: string[];
}

/** What a type is named for: a node may have any type, a value only an atomic one. */
type TypeUse = "node" | "atomic" | "cast";

const without = (names: Set<string>, ...excluded: string[]): Set<string> =>
  new Set([...names].filter((name) => !excluded.includes(name)));

const NODE_TYPES = new Set([...BUILTIN_TYPE_NAMES["1.1"], "untyped", "untypedAtomic"]);
const ATOMIC_TYPES = without(
  NODE_TYPES,
  ...["untyped", "anyType", "anySimpleType", "error", "NMTOKENS", "IDREFS", "ENTITIES"],
);

const TYPES: Record<TypeUse, Set<string>> = {
  node: NODE_TYPES,
  atomic: ATOMIC_TYPES,
  cast: without(ATOMIC_TYPES, "anyAtomicType", "NOTATION"),
};

/** Resolves the names in an expression. */
export class Names {
  constructor(private readonly context: StaticContext) {}

  /** A name or wildcard. Without a prefix it is in `defaultNamespace`. */
  resolve(name: string, defaultNamespace = ""): NamePattern {
    if (name === "*") return {};
    const [localName, prefix] = name.split(":").reverse();
    return {
      namespace: prefix === undefined ? defaultNamespace : this.namespaceOf(prefix),
      localName: localName === "*" ? undefined : localName,
    };
  }

  element(name: string): NamePattern {
    return this.resolve(name, this.context.elementNamespace);
  }

  type(name: string, use: TypeUse): string {
    const { namespace, localName } = this.element(name);
    if (namespace === XSD_NAMESPACE && TYPES[use].has(localName!)) return `xs:${localName}`;
    throw new XPathStaticError(
      namespace === XSD_NAMESPACE && NODE_TYPES.has(localName!)
        ? `The type ${name} cannot be used here: it is not a type for ${use === "cast" ? "a cast" : "an atomic value"}.`
        : `The type ${name} is not known. checkr supports the built-in types of XSD here.`,
    );
  }

  /** The name of a variable as one string, so that two prefixes for one namespace are the same. */
  variable(name: string): string {
    const { namespace, localName } = this.resolve(name);
    return namespace ? `{${namespace}}${localName}` : localName!;
  }

  private namespaceOf(prefix: string): string | undefined {
    // `*` in `*:a` accepts every namespace
    if (prefix === "*") return undefined;
    const namespace = prefix === "xml" ? XML_NAMESPACE : this.context.namespaceOf(prefix);
    if (!namespace) throw new XPathStaticError(`The prefix ${prefix} is not declared.`);
    return namespace;
  }
}
