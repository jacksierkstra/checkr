import { ValidationError } from "@lib/types/validation.js";
import { XSDElement, XSDIdentityConstraint, XSDSchema } from "@lib/types/xsd.js";
import { XMLDocument } from "@lib/types/xml.js";
import { selectNodes } from "@lib/validator/utils/identityPath.js";
import { directChildElements, matchesSchemaElement } from "@lib/validator/utils/schemaMatch.js";

function nodeValue(node: Node): string {
  return (node.nodeType === 2 ? (node.nodeValue ?? "") : (node.textContent ?? "")).trim();
}

// Never part of a value: XML does not allow this character.
const SEPARATOR = "\u0000";

const childSchemas = (schema: XSDElement): XSDElement[] => [
  ...(schema.children || []),
  ...(schema.choices || []).flatMap((choice) => choice.elements),
];

/** The element that carries the constraint, and its declaration. */
interface Scope {
  node: Element;
  schema: XSDElement;
}

/** The declaration of `node`, followed down from the scope. */
function findDeclaration(node: Node, scope: Scope): XSDElement | undefined {
  if (node === scope.node) return scope.schema;
  const parent = node.parentNode && findDeclaration(node.parentNode, scope);
  if (!parent) return undefined;
  return childSchemas(parent).find((child) => matchesSchemaElement(node as Element, child));
}

/** An empty value is a value, but an empty element with `complexContent` has none. */
const hasValue = (node: Node, scope: Scope): boolean =>
  node.nodeType === 2 || nodeValue(node) !== "" || !findDeclaration(node, scope)?.complexContent;

/** The values of all fields of a node, in order, or `undefined` when a field has no value. */
function evaluateFieldValues(
  context: Node,
  constraint: XSDIdentityConstraint,
  scope: Scope,
): string[] | undefined {
  // A selector that ends in an attribute is a schema error; an attribute has no fields.
  if (context.nodeType !== 1) return undefined;
  const nodesByField = constraint.fields.map((field) =>
    selectNodes(context as Element, field, constraint.namespaces).filter((node) =>
      hasValue(node, scope),
    ),
  );
  if (nodesByField.some((nodes) => nodes.length === 0)) return undefined;
  return nodesByField.flat().map((node) => nodeValue(node));
}

function collectConstraints(xmlNode: Element, schema: XSDElement, errors: ValidationError[]): void {
  const constraints = schema.identityConstraints ?? [];
  if (constraints.length === 0) return;

  const valuesByName = new Map<string, Set<string>>();

  for (const constraint of constraints) {
    if (constraint.kind === "keyref") continue;

    const selectedNodes = selectNodes(xmlNode, constraint.selector, constraint.namespaces);
    const localValues = new Set<string>();

    for (const selectedNode of selectedNodes) {
      const fieldValues = evaluateFieldValues(selectedNode, constraint, { node: xmlNode, schema });
      if (!fieldValues) {
        if (constraint.kind === "key") {
          errors.push({
            code: "MISSING_REQUIRED_ELEMENT",
            message: `Key constraint '${constraint.name}' is missing a required field inside <${schema.name}>.`,
            element: schema.name,
          });
        }
        continue;
      }

      const valueKey = fieldValues.join(SEPARATOR);
      if (localValues.has(valueKey)) {
        errors.push({
          code: "UNIQUENESS_VIOLATION",
          message: `Identity constraint '${constraint.name}' has duplicate values inside <${schema.name}>.`,
          element: schema.name,
          expected: "unique field values",
          actual: fieldValues.join(", "),
        });
      } else {
        localValues.add(valueKey);
      }
    }

    valuesByName.set(constraint.name, localValues);
  }

  for (const constraint of constraints) {
    if (constraint.kind !== "keyref" || !constraint.refer) continue;

    const selectedNodes = selectNodes(xmlNode, constraint.selector, constraint.namespaces);
    const referenced = valuesByName.get(constraint.refer);
    for (const selectedNode of selectedNodes) {
      const fieldValues = evaluateFieldValues(selectedNode, constraint, { node: xmlNode, schema });
      // An incomplete keyref refers to nothing, so there is nothing to check.
      if (!fieldValues || referenced?.has(fieldValues.join(SEPARATOR))) continue;
      const actual = fieldValues.join(", ");
      errors.push({
        code: "REFERENCE_VIOLATION",
        message: `Identity constraint '${constraint.name}' references missing value '${actual}'.`,
        element: schema.name,
        expected: constraint.refer,
        actual,
      });
    }
  }

  for (const childSchema of childSchemas(schema)) {
    const childNodes = directChildElements(xmlNode).filter((child) =>
      matchesSchemaElement(child, childSchema),
    );
    childNodes.forEach((childNode) => collectConstraints(childNode, childSchema, errors));
  }
}

export const validateIdentityConstraints = (
  xmlDoc: XMLDocument,
  schema: XSDSchema,
): ValidationError[] => {
  const errors: ValidationError[] = [];

  for (const rootSchema of schema.elements) {
    const rootNodes = Array.from(xmlDoc.childNodes).filter(
      (child): child is Element =>
        child.nodeType === 1 && matchesSchemaElement(child as Element, rootSchema),
    );
    rootNodes.forEach((node) => collectConstraints(node, rootSchema, errors));
  }

  return errors;
};
