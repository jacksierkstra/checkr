import { directChildElements } from "@lib/xsd/utils/nodes.js";
import { DESCENDANTS, IDENTITY_STEP } from "@lib/xsd/utils/identityStep.js";

/** An element, or one of its attributes by namespace and name. */
export interface Selected {
  node: Element;
  attribute?: string;
}

/** What the steps of a path need to know. */
export interface PathContext {
  /** The namespace of a prefix in the path. */
  namespaceOf(prefix: string): string | null;
  /** The namespace of an element name without a prefix, if it has one. An attribute without a prefix never does. */
  defaultNamespace?: string;
  /** The attributes of an element, each as its namespace, a space and its name. */
  attributesOf(node: Element): Iterable<string>;
}

const followStep = (node: Element, step: string, context: PathContext): Selected[] => {
  if (step === ".") return [{ node }];
  const [, axis = "child", prefix, name] = IDENTITY_STEP.exec(step) ?? [];
  const isChild = axis.startsWith("child");
  const byDefault = isChild ? context.defaultNamespace : undefined;
  const namespace = prefix ? context.namespaceOf(prefix) : (byDefault ?? "");
  // An undeclared prefix is an error in the schema: it selects nothing.
  if (!name || (prefix && !namespace)) return [];

  const matches = (uri: string, localName: string): boolean =>
    (name === "*" && !prefix) || (uri === namespace && (name === "*" || localName === name));
  if (isChild)
    return directChildElements(node)
      .filter((child) => matches(child.namespaceURI ?? "", child.localName))
      .map((child) => ({ node: child }));
  return [...context.attributesOf(node)]
    .filter((attribute) => {
      const [uri, localName] = attribute.split(" ");
      return matches(uri, localName);
    })
    .map((attribute) => ({ node, attribute }));
};

const followPath = (start: Element, path: string, context: PathContext): Selected[] => {
  const relative = path.replace(DESCENDANTS, "");
  const starts =
    relative === path ? [start] : [start, ...Array.from(start.getElementsByTagNameNS("*", "*"))];
  return relative.split("/").reduce<Selected[]>(
    (found, step) =>
      found
        .filter(({ attribute }) => attribute === undefined)
        .flatMap(({ node }) => followStep(node, step.trim(), context)),
    starts.map((node) => ({ node })),
  );
};

/**
 * What the `xpath` of an xs:selector or xs:field selects, each once. Supports only the XPath subset of XSD 1.0
 * (Structures, 3.11.6); any other expression selects nothing. The result is not always in document order.
 */
export const selectNodes = (start: Element, xpath: string, context: PathContext): Selected[] => {
  const seen = new Map<Element, Set<string | undefined>>();
  return xpath
    .split("|")
    .flatMap((path) => followPath(start, path.trim(), context))
    .filter(({ node, attribute }) => {
      const known = seen.get(node) ?? new Set();
      if (known.has(attribute)) return false;
      seen.set(node, known.add(attribute));
      return true;
    });
};
