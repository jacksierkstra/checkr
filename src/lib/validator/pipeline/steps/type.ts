import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { NumericValue, XSDElement } from "@lib/types/xsd.js";
import { isNumericType, isValidBuiltinType } from "@lib/validator/builtinTypeCheck.js";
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
  const errors: ValidationError[] = [];
  const rawText = node.textContent ?? "";
  const whiteSpaceMode = schema.whiteSpace ?? schema.restriction?.whiteSpace;
  const text = whiteSpaceMode ? normalizeWhiteSpace(rawText, whiteSpaceMode) : rawText.trim();

  // Handle xsi:nil — nil elements skip type/content validation
  const isNil =
    node.getAttributeNS(XSI_NAMESPACE, "nil") === "true" || node.getAttribute("xsi:nil") === "true";
  if (isNil) {
    if (!schema.nillable) {
      return [
        {
          code: "NIL_NOT_ALLOWED",
          message: `Element <${schema.name}> has xsi:nil="true" but is not declared nillable in the schema.`,
          element: schema.name,
        },
      ];
    }
    if (text) {
      return [
        {
          code: "TYPE_MISMATCH",
          message: `Element <${schema.name}> has xsi:nil="true" but contains text content.`,
          element: schema.name,
        },
      ];
    }
    return [];
  }

  // Skip validation if no type is specified
  if (!schema.type && !schema.listItemType && !schema.unionMemberTypes) return errors;

  // Handle xs:list validation — split text into tokens and validate each
  if (schema.listItemType) {
    const tokens = text.trim() ? text.trim().split(/\s+/) : [];
    const fakeSchema: XSDElement = { name: schema.name, type: schema.listItemType };
    for (const token of tokens) {
      const fakeNode = node.ownerDocument!.createElement("__token__");
      fakeNode.textContent = token;
      const tokenErrors = validateType(fakeNode as unknown as Element, fakeSchema);
      if (tokenErrors.length > 0) {
        errors.push({
          code: "TYPE_MISMATCH",
          message: `Element <${schema.name}> list item '${token}' is invalid for type ${schema.listItemType}.`,
          element: schema.name,
        });
      }
    }
    // List-level facet checks (applied to token count / full value, not individual items)
    const tokenCount = tokens.length;
    if (schema.length !== undefined && tokenCount !== schema.length) {
      errors.push({
        code: "RANGE_VIOLATION",
        message: `Element <${schema.name}> list must contain exactly ${schema.length} items, but found ${tokenCount}.`,
        element: schema.name,
        expected: schema.length,
        actual: tokenCount,
      });
    }
    if (schema.minLength !== undefined && tokenCount < schema.minLength) {
      errors.push({
        code: "RANGE_VIOLATION",
        message: `Element <${schema.name}> list must contain at least ${schema.minLength} items, but found ${tokenCount}.`,
        element: schema.name,
        expected: schema.minLength,
        actual: tokenCount,
      });
    }
    if (schema.maxLength !== undefined && tokenCount > schema.maxLength) {
      errors.push({
        code: "RANGE_VIOLATION",
        message: `Element <${schema.name}> list must contain at most ${schema.maxLength} items, but found ${tokenCount}.`,
        element: schema.name,
        expected: schema.maxLength,
        actual: tokenCount,
      });
    }
    if (schema.enumeration && schema.enumeration.length > 0) {
      if (!schema.enumeration.includes(text.trim())) {
        errors.push({
          code: "TYPE_MISMATCH",
          message: `Element <${schema.name}> list value "${text.trim()}" must be one of [${schema.enumeration.join(", ")}].`,
          element: schema.name,
          expected: schema.enumeration,
          actual: text.trim(),
        });
      }
    }
    if (schema.pattern) {
      const regex = new RegExp(schema.pattern);
      if (!regex.test(text.trim())) {
        errors.push({
          code: "PATTERN_MISMATCH",
          message: `Element <${schema.name}> list value "${text.trim()}" does not match the pattern /${schema.pattern}/.`,
          element: schema.name,
        });
      }
    }
    return errors;
  }

  // Handle xs:union validation — value is valid if it matches any member type (named or inline)
  const hasNamedMembers = schema.unionMemberTypes && schema.unionMemberTypes.length > 0;
  const hasInlineMembers = schema.unionInlineMembers && schema.unionInlineMembers.length > 0;
  if (hasNamedMembers || hasInlineMembers) {
    const validNamed = hasNamedMembers
      ? schema.unionMemberTypes!.some((memberType) => {
          const fakeSchema: XSDElement = { name: schema.name, type: memberType };
          const fakeNode = node.ownerDocument!.createElement("__union__");
          fakeNode.textContent = text;
          return validateType(fakeNode as unknown as Element, fakeSchema).length === 0;
        })
      : false;

    const validInline = hasInlineMembers
      ? schema.unionInlineMembers!.some((member) => {
          const fakeSchema: XSDElement = {
            name: schema.name,
            type: member.type,
            enumeration: member.enumeration,
            pattern: member.pattern,
            minInclusive: member.minInclusive,
            maxInclusive: member.maxInclusive,
            minExclusive: member.minExclusive,
            maxExclusive: member.maxExclusive,
          };
          const fakeNode = node.ownerDocument!.createElement("__union__");
          fakeNode.textContent = text;
          return validateType(fakeNode as unknown as Element, fakeSchema).length === 0;
        })
      : false;

    if (!validNamed && !validInline) {
      const memberDesc = [
        ...(schema.unionMemberTypes ?? []),
        ...(schema.unionInlineMembers ?? []).map((m) => m.type ?? "anonymous"),
      ].join(", ");
      errors.push({
        code: "TYPE_MISMATCH",
        message: `Element <${schema.name}> value "${text}" does not match any of the union member types [${memberDesc}].`,
        element: schema.name,
      });
    }
    return errors;
  }

  // Skip remaining validation if no type is specified (listItemType and unionMemberTypes handled above)
  if (!schema.type) return errors;

  // Handle enumeration validation
  if (schema.enumeration && schema.enumeration.length > 0) {
    if (!schema.enumeration.includes(text)) {
      errors.push({
        code: "TYPE_MISMATCH",
        message: `Element <${schema.name}> must be one of [${schema.enumeration.join(", ")}], but found "${text}".`,
        element: schema.name,
      });
    }
  }

  // Handle pattern validation
  if (schema.pattern) {
    try {
      // An XSD pattern matches the whole value
      const regex = new RegExp(`^(?:${schema.pattern})$`);
      if (!regex.test(text)) {
        errors.push({
          code: "PATTERN_MISMATCH",
          message: `Element <${schema.name}> must match pattern "${schema.pattern}", but found "${text}".`,
          element: schema.name,
        });
      }
    } catch {
      errors.push({
        code: "PATTERN_MISMATCH",
        message: `Element <${schema.name}> has an invalid pattern "${schema.pattern}" in the schema definition.`,
        element: schema.name,
      });
    }
  }

  // Handle length constraints
  if (schema.minLength !== undefined && text.length < schema.minLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have a minimum length of ${schema.minLength}, but found length ${text.length}.`,
      element: schema.name,
    });
  }

  if (schema.maxLength !== undefined && text.length > schema.maxLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have a maximum length of ${schema.maxLength}, but found length ${text.length}.`,
      element: schema.name,
    });
  }

  if (schema.length !== undefined && text.length !== schema.length) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must have exactly ${schema.length} characters, but found length ${text.length}.`,
      element: schema.name,
    });
  }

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
};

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
