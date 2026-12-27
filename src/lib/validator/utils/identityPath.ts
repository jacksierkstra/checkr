import { directChildElements } from "@lib/validator/utils/schemaMatch.js";

const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

// Axis, prefix and local name of one step: `a`, `p:a`, `*`, `p:*`, `@a`, `child::a`, `attribute::a`.
const STEP = /^(?:(@|child\s*::|attribute\s*::)\s*)?(?:([^\s:/@*()[\]]+):)?([^\s:/@*()[\]]+|\*)$/;

type NamedNode = Element | Attr;

function followStep(
  context: Element,
  step: string,
  namespaces: Record<string, string>,
): NamedNode[] {
  if (step === ".") return [context];
  const [, axis = "child", prefix, name] = STEP.exec(step) ?? [];
  // An undeclared prefix is an error in the schema: it selects nothing.
  if (!name || (prefix && !namespaces[prefix])) return [];

  const candidates: NamedNode[] = axis.startsWith("child")
    ? directChildElements(context)
    : Array.from(context.attributes).filter((attr) => attr.namespaceURI !== XMLNS_NAMESPACE);
  if (name === "*" && !prefix) return candidates;

  // As in XPath 1.0, a name without a prefix is in no namespace, whatever the default namespace is.
  const namespace = prefix ? namespaces[prefix] : "";
  return candidates.filter(
    (node) => (node.namespaceURI ?? "") === namespace && (name === "*" || node.localName === name),
  );
}

function followPath(
  context: Element,
  path: string,
  namespaces: Record<string, string>,
): NamedNode[] {
  const relative = path.replace(/^\.\s*\/\//, "");
  const start =
    relative === path
      ? [context]
      : [context, ...Array.from(context.getElementsByTagNameNS("*", "*"))];

  return relative
    .split("/")
    .reduce<
      NamedNode[]
    >((nodes, step) => nodes.filter((node): node is Element => node.nodeType === 1).flatMap((node) => followStep(node, step.trim(), namespaces)), start);
}

/**
 * The nodes that the `xpath` of an xs:selector or xs:field selects, each once. Supports only the
 * XPath subset of XSD 1.0 (Structures, 3.11.6); any other expression selects nothing. The result is a
 * set: it is not always in document order.
 */
export function selectNodes(
  context: Element,
  xpath: string,
  namespaces: Record<string, string> = {},
): NamedNode[] {
  return [
    ...new Set(xpath.split("|").flatMap((path) => followPath(context, path.trim(), namespaces))),
  ];
}
