import { ValidationError } from "@lib/types/validation.js";
import { XSDElement, XSDIdentityConstraint, XSDSchema } from "@lib/types/xsd.js";
import { XMLDocument } from "@lib/types/xml.js";
import { selectNodes } from "@lib/validator/utils/identityPath.js";
import { directChildElements, matchesSchemaElement } from "@lib/validator/utils/schemaMatch.js";

function nodeValue(node: Node): string {
  return (node.nodeType === 2 ? (node.nodeValue ?? "") : (node.textContent ?? "")).trim();
}

function evaluateFieldValues(context: Node, constraint: XSDIdentityConstraint): string[] {
  // A selector that ends in an attribute is a schema error; an attribute has no fields.
  if (context.nodeType !== 1) return [];
  return constraint.fields
    .flatMap((field) => selectNodes(context as Element, field, constraint.namespaces))
    .map((node) => nodeValue(node))
    .filter(Boolean);
}

function collectConstraints(xmlNode: Element, schema: XSDElement, errors: ValidationError[]): void {
  const constraints = schema.identityConstraints ?? [];
  if (constraints.length === 0) return;

  const valuesByName = new Map<string, Set<string>>();

  for (const constraint of constraints) {
    if (constraint.kind === "keyref") continue;

    const selectedNodes = selectNodes(xmlNode, constraint.selector, constraint.namespaces);
    if (selectedNodes.length === 0) {
      if (constraint.kind === "key") {
        errors.push({
          code: "MISSING_REQUIRED_ELEMENT",
          message: `Key constraint '${constraint.name}' did not select any nodes inside <${schema.name}>.`,
          element: schema.name,
        });
      }
      continue;
    }

    const localValues = new Set<string>();

    for (const selectedNode of selectedNodes) {
      const fieldValues = evaluateFieldValues(selectedNode, constraint);
      if (fieldValues.length === 0) {
        if (constraint.kind === "key") {
          errors.push({
            code: "MISSING_REQUIRED_ELEMENT",
            message: `Key constraint '${constraint.name}' is missing a required field inside <${schema.name}>.`,
            element: schema.name,
          });
        }
        continue;
      }

      const valueKey = fieldValues.join("\u0000");
      if (constraint.kind === "unique" || constraint.kind === "key") {
        if (localValues.has(valueKey)) {
          errors.push({
            code: "UNIQUENESS_VIOLATION",
            message: `Identity constraint '${constraint.name}' has duplicate values inside <${schema.name}>.`,
            element: schema.name,
            expected: "unique field values",
            actual: valueKey,
          });
        } else {
          localValues.add(valueKey);
        }
      }
    }

    valuesByName.set(constraint.name, new Set([...localValues]));
  }

  for (const constraint of constraints) {
    if (constraint.kind !== "keyref" || !constraint.refer) continue;

    const selectedNodes = selectNodes(xmlNode, constraint.selector, constraint.namespaces);
    const referenced = valuesByName.get(constraint.refer);
    for (const selectedNode of selectedNodes) {
      const fieldValues = evaluateFieldValues(selectedNode, constraint);
      for (const fieldValue of fieldValues) {
        if (!referenced?.has(fieldValue)) {
          errors.push({
            code: "REFERENCE_VIOLATION",
            message: `Identity constraint '${constraint.name}' references missing value '${fieldValue}'.`,
            element: schema.name,
            expected: constraint.refer,
            actual: fieldValue,
          });
        }
      }
    }
  }

  const childSchemas = [
    ...(schema.children || []),
    ...(schema.choices || []).flatMap((choice) => choice.elements),
  ];

  for (const childSchema of childSchemas) {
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
