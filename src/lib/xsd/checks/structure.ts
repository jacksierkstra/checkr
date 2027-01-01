import { ValidationError } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { Shape, isAttributeOf11, isElementOf11, shapeFor } from "@lib/xsd/checks/shapes.js";
import { directChildElements } from "@lib/xsd/utils/nodes.js";
import { XSD_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { isValidBuiltinType, normalizeSpace } from "@lib/xsd/utils/builtinTypeCheck.js";
import { placeOf } from "@lib/xsd/utils/locations.js";
import { patternToRegExp } from "@lib/xsd/utils/xsdPattern.js";

const setOf = (names: string): RegExp => new RegExp(`^(#all|((${names})( (?!$)|$))*)$`);

/** The types of attribute values that one pattern describes. */
const VALUE_TYPES = new Map<string, RegExp>([
  ["namespace", /./],
  ["occurs", /^(\+?\d+|-0+|unbounded)$/],
  ["zeroOrOne", /^\+?0*[01]$/],
  ["one", /^\+?0*1$/],
  ["form", /^(qualified|unqualified)$/],
  ["use", /^(optional|prohibited|required)$/],
  ["processContents", /^(lax|skip|strict)$/],
  ["whiteSpace", /^(preserve|replace|collapse)$/],
  ["explicitTimezone", /^(optional|required|prohibited)$/],
  ["wildcard", /^(##any|##other|((##targetNamespace|##local|(?!##)\S+)( |$))*)$/],
  ["notNamespace", /^((##targetNamespace|##local|(?!##)\S+)( |$))*$/],
  ["openContentMode", /^(none|interleave|suffix)$/],
  ["defaultOpenContentMode", /^(interleave|suffix)$/],
  ["elementBlock", setOf("extension|restriction|substitution")],
  ["derivation", setOf("extension|restriction")],
  ["simpleDerivation", setOf("list|union|restriction")],
  ["anyDerivation", setOf("extension|restriction|list|union")],
]);

const isPattern = (value: string, version: XsdVersion): boolean => {
  try {
    patternToRegExp(value, version);
    return true;
  } catch {
    return false;
  }
};

const isValid = (value: string, type: string, version: XsdVersion): boolean => {
  if (type === "attributeName") return value !== "xmlns" && isValid(value, "NCName", version);
  if (type === "pattern") return isPattern(value, version);
  if (type === "notQName")
    return isValid(value.replace(/##defined(Sibling)?(?= |$)/g, "_"), "qnames", version);
  if (type === "qnames") return value.split(" ").every((name) => isValid(name, "QName", version));
  return VALUE_TYPES.get(type)?.test(value) ?? isValidBuiltinType(value, `xs:${type}`, version);
};

const valueOf = (node: Element, attribute: string): string | undefined => {
  const raw = node.getAttributeNode(attribute)?.value;
  return raw === undefined ? undefined : normalizeSpace(raw, "collapse");
};

export const invalid = (message: string, actual: string): ValidationError => ({
  code: "SCHEMA_INVALID",
  message,
  actual,
});

/** The start tag of a node in a message, with the attribute that tells it from others, and its document. */
export const tagOf = (node: Element): string => {
  const key = ["name", "ref"].find((attribute) => node.hasAttribute(attribute));
  const attribute = key ? ` ${key}="${node.getAttribute(key)}"` : "";
  return `<${node.nodeName}${attribute}>${placeOf(node)}`;
};

/** What to add to the message about something that only XSD 1.1 has. */
const HINTS: Record<XsdVersion, string> = {
  "1.0": ' It is part of XSD 1.1: use new Checkr({ xsdVersion: "1.1" }).',
  "1.1": " checkr does not support this part of XSD 1.1 yet.",
};

/** One element to check, with its place and the version of XSD that applies. */
interface Checked {
  node: Element;
  parent?: string;
  shape: Shape;
  version: XsdVersion;
}

const checkAttributes = ({ node, parent, shape, version }: Checked): ValidationError[] => {
  const errors = Array.from(node.attributes).flatMap(({ name, namespaceURI, value: raw }) => {
    if (name === "xml:lang" && !isValid(normalizeSpace(raw, "collapse"), "language", version))
      return [invalid(`"${raw}" is not a language for "xml:lang" on ${tagOf(node)}.`, raw)];
    // The schema for schemas leaves other namespaces free, and a namespace declaration is in one
    if (namespaceURI && namespaceURI !== XSD_NAMESPACE) return [];
    const type = shape.attributes.get(name)?.type;
    if (!type) {
      const hint = isAttributeOf11(name, node.localName, parent) ? HINTS[version] : "";
      return [invalid(`The attribute "${name}" is not allowed on ${tagOf(node)}.${hint}`, name)];
    }
    // The spaces in a pattern count
    const value = type === "pattern" ? raw : (valueOf(node, name) ?? "");
    if (isValid(value, type, version)) return [];
    return [invalid(`"${value}" is not a value for "${name}" on ${tagOf(node)}.`, value)];
  });
  for (const [name, { required }] of shape.attributes) {
    if (required && !node.hasAttribute(name))
      errors.push(invalid(`The attribute "${name}" is missing on ${tagOf(node)}.`, name));
  }
  return errors;
};

/** The rules on attributes and children together. */
const checkCombinations = (
  { node, shape, version }: Checked,
  children: string[],
): ValidationError[] => {
  const has = (name: string) => node.hasAttribute(name) || children.includes(name);
  const errors = shape.conflicts
    .filter(([attribute]) => node.hasAttribute(attribute))
    .flatMap(([attribute, others]) =>
      others
        .filter(has)
        .map((other) =>
          invalid(`"${attribute}" and "${other}" cannot be together on ${tagOf(node)}.`, other),
        ),
    );
  for (const group of shape.oneOf) {
    if (group.filter(has).length === 1) continue;
    const names = group.join('" and "');
    errors.push(invalid(`${tagOf(node)} must have exactly one of "${names}".`, node.localName));
  }
  if (node.localName === "union" && !has("simpleType") && !valueOf(node, "memberTypes"))
    errors.push(invalid(`${tagOf(node)} has no member types.`, "union"));

  if (node.localName === "notation" && !has("public") && !has("system"))
    errors.push(invalid(`${tagOf(node)} needs "public" or "system".`, "notation"));

  // Structures 1.1, 3.4.3
  if (node.localName === "openContent" && has("any") === (valueOf(node, "mode") === "none"))
    errors.push(invalid(`${tagOf(node)} needs an xs:any, unless its mode is "none".`, "any"));

  const use = valueOf(node, "use") ?? "optional";
  if (node.hasAttribute("default") && use !== "optional")
    errors.push(invalid(`"default" needs use="optional" on ${tagOf(node)}.`, use));
  // Structures 1.1, 3.2.3
  if (version === "1.1" && node.hasAttribute("fixed") && use === "prohibited")
    errors.push(invalid(`"fixed" cannot be with use="prohibited" on ${tagOf(node)}.`, use));

  const [min, max] = [valueOf(node, "minOccurs") ?? "1", valueOf(node, "maxOccurs") ?? "1"];
  if (Number(min) > Number(max))
    errors.push(invalid(`minOccurs is higher than maxOccurs on ${tagOf(node)}.`, min));
  return errors;
};

const checkContent = ({ node, shape, version }: Checked): ValidationError[] => {
  const children = directChildElements(node);
  const allowed = new Set(shape.content.match(/\w+/g));
  const errors = children
    .filter((child) => child.namespaceURI !== XSD_NAMESPACE || !allowed.has(child.localName))
    .map((child) => {
      const isOf11 =
        child.namespaceURI === XSD_NAMESPACE &&
        isElementOf11(child.localName) &&
        !shapeFor(version, child.localName, node.localName);
      const hint = isOf11 ? HINTS[version] : "";
      return invalid(`${tagOf(child)} is not allowed in ${tagOf(node)}.${hint}`, child.nodeName);
    });

  const names = children.map((child) => child.localName);
  if (errors.length === 0 && !shape.order.test(names.map((name) => `${name},`).join("")))
    errors.push(
      invalid(`The children of ${tagOf(node)} must be: ${shape.content}.`, names.join(" ")),
    );

  const text = Array.from(node.childNodes)
    .filter(({ nodeType }) => nodeType === 3 || nodeType === 4)
    .map(({ nodeValue }) => nodeValue ?? "")
    .join("")
    .trim();
  if (text) errors.push(invalid(`Text is not allowed in ${tagOf(node)}.`, text));
  return errors;
};

/** Reports everything in the schema that the schema for schemas does not allow, and every `id` that is used twice. */
export const checkStructure = (root: Element, version: XsdVersion): ValidationError[] => {
  if (root.namespaceURI !== XSD_NAMESPACE || root.localName !== "schema")
    return [
      invalid(
        `The root of a schema${placeOf(root)} must be <schema> of ${XSD_NAMESPACE}.`,
        root.nodeName,
      ),
    ];

  const ids = new Set<string>();
  const checkId = (node: Element): ValidationError[] => {
    const id = valueOf(node, "id");
    if (!id) return [];
    if (ids.has(id)) return [invalid(`The id "${id}"${placeOf(node)} is used more than once.`, id)];
    ids.add(id);
    return [];
  };

  const check = (node: Element, parent?: string): ValidationError[] => {
    const shape = node.namespaceURI === XSD_NAMESPACE && shapeFor(version, node.localName, parent);
    if (!shape) return []; // Reported on the parent
    const checked = { node, parent, shape, version };
    const errors = checkAttributes(checked);
    // These two hold free text
    if (node.localName === "appinfo" || node.localName === "documentation") return errors;
    const children = directChildElements(node);
    return [
      ...errors,
      ...checkId(node),
      ...checkCombinations(
        checked,
        children.map((child) => child.localName),
      ),
      ...checkContent(checked),
      ...children.flatMap((child) => check(child, node.localName)),
    ];
  };
  return check(root);
};
