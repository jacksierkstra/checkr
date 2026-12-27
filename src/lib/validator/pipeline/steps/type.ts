import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { NumericValue, XSDElement } from "@lib/types/xsd.js";
import { isNumericType, isValidBuiltinType } from "@lib/validator/builtinTypeCheck.js";
import { valueLength } from "@lib/validator/utils/valueLength.js";
import { patternToRegExp } from "@lib/validator/utils/xsdPattern.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";

const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

function normalizeWhiteSpace(raw: string, mode: "preserve" | "replace" | "collapse"): string {
  switch (mode) {
    case "preserve":
      return raw;
    case "replace":
      return raw.replace(/[\t\n\r]/g, " ");
    case "collapse":
      return raw
        .replace(/[\t\n\r]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
  }
}

/**
 * Type validation step to enforce XSD-defined types and constraints.
 */
export const validateType: NodeValidationStep = (node, schema) => {
  const rawText = node.textContent ?? "";
  const whiteSpaceMode = schema.whiteSpace ?? schema.restriction?.whiteSpace;
  const text = whiteSpaceMode ? normalizeWhiteSpace(rawText, whiteSpaceMode) : rawText.trim();

  if (isNil(node)) return validateNil(text, schema);
  if (schema.listItemType) return validateList(text.trim(), schema, schema.listItemType);
  if (isUnion(schema)) return validateUnion(text, schema);
  return validateScalar(text, schema);
};

/** Whether the element says it is empty on purpose, so that its type does not apply. */
export function isNil(node: Element): boolean {
  return (
    node.getAttributeNS(XSI_NAMESPACE, "nil") === "true" || node.getAttribute("xsi:nil") === "true"
  );
}

/** A nil element must be declared nillable and have no text; its type does not apply. */
function validateNil(text: string, schema: XSDElement): ValidationError[] {
  if (!schema.nillable) {
    return [
      {
        code: "NIL_NOT_ALLOWED",
        message: `Element <${schema.name}> has xsi:nil="true" but is not declared nillable in the schema.`,
        element: schema.name,
      },
    ];
  }
  if (!text) return [];
  return [
    {
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> has xsi:nil="true" but contains text content.`,
      element: schema.name,
    },
  ];
}

/** Each item must fit the item type; the facets apply to the item count and to the whole value. */
function validateList(text: string, schema: XSDElement, itemType: string): ValidationError[] {
  const items = text ? text.split(/\s+/) : [];
  const errors: ValidationError[] = items
    .filter((item) => validateScalar(item, { name: schema.name, type: itemType }).length > 0)
    .map((item) => ({
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> list item '${item}' is invalid for type ${itemType}.`,
      element: schema.name,
    }));
  validateListLength(items.length, schema, errors);
  validateListValue(text, schema, errors);
  return errors;
}

function validateListLength(count: number, schema: XSDElement, errors: ValidationError[]): void {
  const check = (
    limit: number | undefined,
    holds: (limit: number) => boolean,
    relation: string,
  ): void => {
    if (limit === undefined || holds(limit)) return;
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> list must contain ${relation} ${limit} items, but found ${count}.`,
      element: schema.name,
      expected: limit,
      actual: count,
    });
  };
  check(schema.length, (limit) => count === limit, "exactly");
  check(schema.minLength, (limit) => count >= limit, "at least");
  check(schema.maxLength, (limit) => count <= limit, "at most");
}

/** Enumeration and pattern of a list. Unlike in `validatePattern`, a partial match is enough. */
function validateListValue(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const { enumeration, pattern } = schema;
  if (enumeration?.length && !enumeration.includes(text)) {
    errors.push({
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> list value "${text}" must be one of [${enumeration.join(", ")}].`,
      element: schema.name,
      expected: enumeration,
      actual: text,
    });
  }
  if (pattern && !new RegExp(pattern).test(text)) {
    errors.push({
      code: "PATTERN_MISMATCH",
      message: `Element <${schema.name}> list value "${text}" does not match the pattern /${pattern}/.`,
      element: schema.name,
    });
  }
}

/** Inline members count only next to a type or named members. Without either, nothing is checked. */
function isUnion(schema: XSDElement): boolean {
  if (schema.unionMemberTypes?.length) return true;
  return Boolean(schema.unionInlineMembers?.length && (schema.unionMemberTypes || schema.type));
}

/** The value must fit at least one member type, named or inline. */
function validateUnion(text: string, schema: XSDElement): ValidationError[] {
  const members = [
    ...(schema.unionMemberTypes ?? []).map((type) => ({ type })),
    ...(schema.unionInlineMembers ?? []),
  ];
  const value = text.trim();
  if (members.some((member) => !validateScalar(value, { name: schema.name, ...member }).length)) {
    return [];
  }
  const memberDesc = members.map((member) => member.type ?? "anonymous").join(", ");
  return [
    {
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> value "${text}" does not match any of the union member types [${memberDesc}].`,
      element: schema.name,
    },
  ];
}

/** A single value: its facets, then its built-in type. Without a type nothing is checked. */
function validateScalar(text: string, schema: XSDElement): ValidationError[] {
  if (!schema.type) return [];

  const errors: ValidationError[] = [];
  validateEnumeration(text, schema, errors);
  validatePattern(text, schema, errors);
  validateLength(text, schema, errors);

  if (!isValidBuiltinType(text, schema.type)) {
    errors.push({
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> must be a valid ${schema.type}, but found "${text}".`,
      element: schema.name,
    });
  } else if (isNumericType(schema.type)) {
    validateRangeFacets(text, schema, errors);
    validateDigitFacets(text, schema, errors);
  } else if (schema.type === "xs:NOTATION") {
    validateNotationDeclared(text, schema, errors);
  }

  return errors;
}

function validateEnumeration(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const { enumeration } = schema;
  if (!enumeration?.length || enumeration.includes(text)) return;
  errors.push({
    code: "TYPE_MISMATCH",
    message: `Element <${schema.name}> must be one of [${enumeration.join(", ")}], but found "${text}".`,
    element: schema.name,
  });
}

/** An XSD pattern matches the whole value. */
function validatePattern(text: string, schema: XSDElement, errors: ValidationError[]): void {
  if (!schema.pattern) return;
  try {
    if (patternToRegExp(`^(?:${schema.pattern})$`).test(text)) return;
    errors.push({
      code: "PATTERN_MISMATCH",
      message: `Element <${schema.name}> must match pattern "${schema.pattern}", but found "${text}".`,
      element: schema.name,
    });
  } catch {
    errors.push({
      code: "PATTERN_MISMATCH",
      message: `Element <${schema.name}> has an invalid pattern "${schema.pattern}" in the schema definition.`,
      element: schema.name,
    });
  }
}

function validateLength(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const length = valueLength(text, schema.type);
  if (length === undefined) return;

  if (schema.minLength !== undefined && length < schema.minLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have a minimum length of ${schema.minLength}, but found length ${length}.`,
      element: schema.name,
    });
  }

  if (schema.maxLength !== undefined && length > schema.maxLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have a maximum length of ${schema.maxLength}, but found length ${length}.`,
      element: schema.name,
    });
  }

  if (schema.length !== undefined && length !== schema.length) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have exactly ${schema.length} characters, but found length ${length}.`,
      element: schema.name,
    });
  }
}

/** The value must name a notation that the schema declares, when it declares any. */
function validateNotationDeclared(
  text: string,
  schema: XSDElement,
  errors: ValidationError[],
): void {
  const { notations } = schema;
  if (!notations?.length) return;
  const localValue = text.replace(/^.*:/, "");
  if (notations.includes(localValue) || notations.includes(text)) return;
  errors.push({
    code: "TYPE_MISMATCH",
    message: `Element <${schema.name}> references undeclared notation '${text}'.`,
    element: schema.name,
    expected: notations.join(", "),
    actual: text,
  });
}

/**
 * Range facets. Each test states what must hold, so NaN, which compares false with everything, fails.
 */
function validateRangeFacets(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const value = parseNumericValue(text);
  const check = (
    limit: NumericValue | undefined,
    holds: (limit: NumericValue) => boolean,
    relation: string,
  ): void => {
    if (limit === undefined || holds(limit)) return;
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have a value ${relation} ${limit}, but found ${text}.`,
      element: schema.name,
    });
  };
  check(schema.minInclusive, (limit) => value >= limit, "greater than or equal to");
  check(schema.maxInclusive, (limit) => value <= limit, "less than or equal to");
  check(schema.minExclusive, (limit) => value > limit, "greater than");
  check(schema.maxExclusive, (limit) => value < limit, "less than");
}

/**
 * Digit facets (totalDigits, fractionDigits). They limit the value, so the sign, an exponent, and
 * leading and trailing zeros do not count.
 */
function validateDigitFacets(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const [intPart, fracPart = ""] = text.replace(/[eE].*|[^\d.]/g, "").split(".");
  const fracCount = fracPart.replace(/0+$/, "").length;
  const totalCount = intPart.replace(/^0+/, "").length + fracCount;

  if (schema.totalDigits !== undefined && totalCount > schema.totalDigits) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have at most ${schema.totalDigits} total digits, but found ${totalCount}.`,
      element: schema.name,
    });
  }

  if (schema.fractionDigits !== undefined && fracCount > schema.fractionDigits) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have at most ${schema.fractionDigits} fraction digits, but found ${fracCount}.`,
      element: schema.name,
    });
  }
}
