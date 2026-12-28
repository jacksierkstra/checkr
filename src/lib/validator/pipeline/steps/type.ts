import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { NumericValue, XSDAttribute, XSDElement, XSDFacets, XSDVariety } from "@lib/types/xsd.js";
import {
  isNumericType,
  isValidBuiltinType,
  normalizeValue,
} from "@lib/validator/builtinTypeCheck.js";
import { elementValue, isNil } from "@lib/validator/utils/elementValue.js";
import { valueLength } from "@lib/validator/utils/valueLength.js";
import { matchesPattern, patternToRegExp } from "@lib/validator/utils/xsdPattern.js";
import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";

/**
 * Type validation step to enforce XSD-defined types and constraints.
 */
export const validateType: NodeValidationStep = (node, schema) => {
  if (isNil(node)) return validateNil((node.textContent ?? "").trim(), schema);
  const raw = elementValue(node, schema);
  if (schema.listItemType) return validateList(raw, schema);
  if (isUnion(schema)) return validateUnion(raw, schema);
  const whiteSpace = schema.whiteSpace ?? schema.restriction?.whiteSpace;
  return validateScalar(raw, { ...schema, whiteSpace });
};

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

const listItems = (value: string): string[] => value.split(/[ \t\n\r]+/).filter(Boolean);

const fits = (value: string, type: XSDFacets & { type?: string }): boolean =>
  validateScalar(value, { name: "", ...type }).length === 0;

const unionMembers = (schema: XSDVariety): (XSDFacets & { type?: string })[] => [
  ...(schema.unionMemberTypes ?? []).map((type) => ({ type })),
  ...(schema.unionInlineMembers ?? []),
];

/** The first member type of a union that accepts the value. */
const acceptingMember = (raw: string, schema: XSDVariety) =>
  unionMembers(schema).find((member) => fits(raw, member));

/**
 * The value with its whitespace normalised. In a union the member type that accepts the value decides
 * (Datatypes 1.0, 4.3.6); a value that no member accepts is left as it is.
 */
export function normalizeByMember(raw: string, schema: XSDElement | XSDAttribute): string {
  if (!isUnion(schema)) return normalizeValue(raw, schema);
  const member = acceptingMember(raw, schema);
  if (!member) return raw;
  // A member without a type is a list or union itself, or restricts an anonymous type: its rule is unknown
  return member.type || member.whiteSpace ? normalizeValue(raw, member) : raw.trim();
}

/** Whether a normalised value is in the enumeration, when there is one. */
export function isEnumerated(value: string, schema: XSDElement | XSDAttribute): boolean {
  const { enumeration } = schema;
  if (!enumeration?.length) return true;
  return enumeration.some((allowed) => normalizeByMember(allowed, schema) === value);
}

/**
 * What is wrong with the items of a list, or with a value that must fit at least one member type of a
 * union, named or inline. The only check of these: elements and attributes both use it.
 */
export function varietyFaults(raw: string, schema: XSDVariety): string[] {
  const { listItemType: type, listItemFacets } = schema;
  if (type) {
    return listItems(raw)
      .filter((item) => !fits(item, { type, ...listItemFacets }))
      .map((item) => `list item '${item}' is invalid for type ${type}.`);
  }
  if (!isUnion(schema) || acceptingMember(raw, schema)) return [];
  const memberDesc = unionMembers(schema)
    .map((member) => member.type ?? "anonymous")
    .join(", ");
  return [`value "${raw.trim()}" does not match any of the union member types [${memberDesc}].`];
}

const varietyErrors = (raw: string, schema: XSDElement): ValidationError[] =>
  varietyFaults(raw, schema).map((fault) => ({
    code: "TYPE_MISMATCH",
    message: `Element <${schema.name}> ${fault}`,
    element: schema.name,
  }));

/** Each item must fit the item type; the facets apply to the item count and to the whole value. */
function validateList(raw: string, schema: XSDElement): ValidationError[] {
  const text = normalizeValue(raw, schema);
  const errors = varietyErrors(raw, schema);
  validateListLength(listItems(raw).length, schema, errors);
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

/** Enumeration and pattern of a list. Both apply to the whole value, not to an item. */
function validateListValue(text: string, schema: XSDElement, errors: ValidationError[]): void {
  const { enumeration, pattern } = schema;
  if (enumeration && !isEnumerated(text, schema)) {
    errors.push({
      code: "TYPE_MISMATCH",
      message: `Element <${schema.name}> list value "${text}" must be one of [${enumeration.join(", ")}].`,
      element: schema.name,
      expected: enumeration,
      actual: text,
    });
  }
  if (pattern && !matchesPattern(text, pattern)) {
    errors.push({
      code: "PATTERN_MISMATCH",
      message: `Element <${schema.name}> list value "${text}" does not match the pattern /${pattern}/.`,
      element: schema.name,
    });
  }
}

function isUnion(schema: XSDVariety): boolean {
  return Boolean(schema.unionMemberTypes?.length || schema.unionInlineMembers?.length);
}

/** The value must fit the facets of the union itself, and a member type. */
function validateUnion(raw: string, schema: XSDElement): ValidationError[] {
  const value = normalizeByMember(raw, schema);
  const errors: ValidationError[] = [];
  validateEnumeration(value, schema, errors);
  validatePattern(value, schema, errors);
  return [...errors, ...varietyErrors(raw, schema)];
}

/** A single value: its facets, then its built-in type when that is known. */
function validateScalar(raw: string, schema: XSDElement): ValidationError[] {
  const text = normalizeValue(raw, schema);
  const errors: ValidationError[] = [];
  validateEnumeration(text, schema, errors);
  validatePattern(text, schema, errors);
  validateLength(text, schema, errors);

  if (!schema.type) return errors;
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
  if (!enumeration || isEnumerated(text, schema)) return;
  errors.push({
    code: "TYPE_MISMATCH",
    message: `Element <${schema.name}> must be one of [${enumeration.join(", ")}], but found "${text}".`,
    element: schema.name,
  });
}

function validatePattern(text: string, schema: XSDElement, errors: ValidationError[]): void {
  if (!schema.pattern) return;
  try {
    if (patternToRegExp(schema.pattern).test(text)) return;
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
  const length = valueLength(text, schema.measuredAs ?? schema.type);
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
