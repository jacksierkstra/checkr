import { ValidationError } from "@lib/types/validation.js";
import { XSDAttribute, XSDElement, XSDIdentityConstraint, XSDSchema } from "@lib/types/xsd.js";
import { XMLDocument } from "@lib/types/xml.js";
import { selectNodes } from "@lib/validator/utils/identityPath.js";
import { elementValue } from "@lib/validator/utils/elementValue.js";
import { getXsiTypeValue } from "@lib/validator/pipeline/steps/xsiType.js";
import {
  directChildElements,
  matchesSchemaAttribute,
  matchesSchemaElement,
} from "@lib/validator/utils/schemaMatch.js";
import { valueKey } from "@lib/validator/utils/valueKey.js";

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
  types: XSDSchema["types"];
}

const childDeclaration = (child: Element, parent: XSDElement): XSDElement | undefined =>
  childSchemas(parent).find((schema) => matchesSchemaElement(child, schema));

/** The declaration of `node`, followed down from the scope. */
function findDeclaration(node: Node, scope: Scope): XSDElement | undefined {
  if (node === scope.node) return scope.schema;
  const parent = node.parentNode && findDeclaration(node.parentNode, scope);
  return parent ? childDeclaration(node as Element, parent) : undefined;
}

const findAttribute = (attr: Attr, scope: Scope): XSDAttribute | undefined =>
  attr.ownerElement
    ? findDeclaration(attr.ownerElement, scope)?.attributes?.find((declared) =>
        matchesSchemaAttribute(attr, declared),
      )
    : undefined;

/** An empty value is a value, but not on an element without a simple type; only one with an xsi:type gets here. */
const hasValue = (node: Node, scope: Scope): boolean =>
  node.nodeType === 2 ||
  (node.textContent ?? "").trim() !== "" ||
  !findDeclaration(node, scope)?.complexContent;

/** The value of a field: as the document has it, for messages, and the key to compare it by. */
interface FieldValue {
  text: string;
  key: string;
}

/** The value of an empty element is its default, which only its declaration knows. */
function fieldValue(node: Element | Attr, scope: Scope): FieldValue {
  const isAttribute = node.nodeType === 2;
  const declaration = isAttribute
    ? findAttribute(node as Attr, scope)
    : findDeclaration(node, scope);
  const raw = isAttribute
    ? (node.nodeValue ?? "")
    : elementValue(node as Element, declaration as XSDElement | undefined);
  return { text: raw.trim(), key: valueKey(raw, declaration, scope.types) };
}

/**
 * The error when a field selects an element without a simple type (XSD 1.0 Structures, 3.11.4).
 * An xsi:type can give it one, and is not looked up here (CK-030).
 */
function fieldTypeErrors(
  context: Node,
  constraint: XSDIdentityConstraint,
  scope: Scope,
): ValidationError[] {
  if (context.nodeType !== 1) return [];
  const isInvalid = constraint.fields
    .flatMap((field) => selectNodes(context as Element, field, constraint.namespaces))
    .some(
      (node) =>
        node.nodeType === 1 &&
        findDeclaration(node, scope)?.complexContent &&
        !getXsiTypeValue(node as Element),
    );
  if (!isInvalid) return [];
  return [
    {
      code: "TYPE_MISMATCH",
      message: `A field of identity constraint '${constraint.name}' selects an element without a simple type inside <${scope.schema.name}>.`,
      element: scope.schema.name,
    },
  ];
}

/** The values of all fields of a node, in order, or `undefined` when a field has no value. */
function evaluateFieldValues(
  context: Node,
  constraint: XSDIdentityConstraint,
  scope: Scope,
): FieldValue[] | undefined {
  // A selector that ends in an attribute is a schema error; an attribute has no fields.
  if (context.nodeType !== 1) return undefined;
  const nodesByField = constraint.fields.map((field) =>
    selectNodes(context as Element, field, constraint.namespaces).filter((node) =>
      hasValue(node, scope),
    ),
  );
  if (nodesByField.some((nodes) => nodes.length === 0)) return undefined;
  return nodesByField.flat().map((node) => fieldValue(node, scope));
}

const rowKey = (values: FieldValue[]): string => values.map(({ key }) => key).join(SEPARATOR);

const rowText = (values: FieldValue[]): string => values.map(({ text }) => text).join(", ");

/** The values of each xs:key and xs:unique that an element can see, by constraint name. */
type KeyValues = Map<string, Set<string>>;

/** Checks an xs:key or xs:unique, and gives the values it found. */
function checkKey(
  constraint: XSDIdentityConstraint,
  scope: Scope,
  errors: ValidationError[],
): Set<string> {
  const element = scope.schema.name;
  const values = new Set<string>();

  for (const node of selectNodes(scope.node, constraint.selector, constraint.namespaces)) {
    const typeErrors = fieldTypeErrors(node, constraint, scope);
    if (typeErrors.length > 0) {
      errors.push(...typeErrors);
      continue;
    }

    const fieldValues = evaluateFieldValues(node, constraint, scope);
    if (!fieldValues) {
      if (constraint.kind === "key") {
        errors.push({
          code: "MISSING_REQUIRED_ELEMENT",
          message: `Key constraint '${constraint.name}' is missing a required field inside <${element}>.`,
          element,
        });
      }
      continue;
    }

    const value = rowKey(fieldValues);
    if (values.has(value)) {
      errors.push({
        code: "UNIQUENESS_VIOLATION",
        message: `Identity constraint '${constraint.name}' has duplicate values inside <${element}>.`,
        element,
        expected: "unique field values",
        actual: rowText(fieldValues),
      });
    }
    values.add(value);
  }
  return values;
}

function checkKeyref(
  constraint: XSDIdentityConstraint,
  scope: Scope,
  keys: KeyValues,
): ValidationError[] {
  const { name, refer, selector, namespaces } = constraint;
  if (!refer) return [];

  return selectNodes(scope.node, selector, namespaces).flatMap((node) => {
    const typeErrors = fieldTypeErrors(node, constraint, scope);
    if (typeErrors.length > 0) return typeErrors;

    const fieldValues = evaluateFieldValues(node, constraint, scope);
    // An incomplete keyref refers to nothing, so there is nothing to check.
    if (!fieldValues || keys.get(refer)?.has(rowKey(fieldValues))) return [];
    const actual = rowText(fieldValues);
    return {
      code: "REFERENCE_VIOLATION",
      message: `Identity constraint '${name}' references missing value '${actual}'.`,
      element: scope.schema.name,
      expected: refer,
      actual,
    };
  });
}

/**
 * The values that children pass up. A child only selects nodes inside itself, so a value from two
 * children belongs to two nodes; it is ambiguous and left out (XSD 1.0 Structures, 3.11.5).
 */
function passedUp(children: KeyValues[]): KeyValues {
  const names = new Set(children.flatMap((keys) => [...keys.keys()]));
  return new Map(
    [...names].map((name) => {
      const seen = new Set<string>();
      const ambiguous = new Set<string>();
      for (const value of children.flatMap((keys) => [...(keys.get(name) ?? [])])) {
        (seen.has(value) ? ambiguous : seen).add(value);
      }
      ambiguous.forEach((value) => seen.delete(value));
      return [name, seen];
    }),
  );
}

/** Checks an element after its descendants, whose keys its own keyrefs can see. */
function checkElement(scope: Scope, errors: ValidationError[]): KeyValues {
  const keys = passedUp(
    directChildElements(scope.node).flatMap((node) => {
      const schema = childDeclaration(node, scope.schema);
      return schema ? [checkElement({ ...scope, node, schema }, errors)] : [];
    }),
  );

  const constraints = scope.schema.identityConstraints ?? [];
  for (const constraint of constraints.filter(({ kind }) => kind !== "keyref")) {
    // The element's own values win over ambiguous ones from below
    const own = checkKey(constraint, scope, errors);
    keys.set(constraint.name, new Set([...(keys.get(constraint.name) ?? []), ...own]));
  }
  for (const constraint of constraints.filter(({ kind }) => kind === "keyref")) {
    errors.push(...checkKeyref(constraint, scope, keys));
  }
  return keys;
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
    rootNodes.forEach((node) =>
      checkElement({ node, schema: rootSchema, types: schema.types }, errors),
    );
  }

  return errors;
};
