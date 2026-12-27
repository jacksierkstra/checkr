import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { valueLength } from "@lib/validator/utils/valueLength.js";
import { isNil } from "@lib/validator/pipeline/steps/type.js";
import { patternToRegExp } from "@lib/validator/utils/xsdPattern.js";

/** False for a pattern that cannot be run either, as in validateType. */
const fitsPattern = (text: string, pattern: string): boolean => {
  try {
    return patternToRegExp(pattern).test(text);
  } catch {
    return false;
  }
};

/**
 * Checks pattern, minLength, maxLength for element text content.
 * Per XSD 1.0 §4.3.4, xs:pattern applies to ALL simple types (not just strings).
 */
export const validateConstraints: NodeValidationStep = (node, schema) => {
  const errors: ValidationError[] = [];

  if (isNil(node)) return errors;

  // If there's no pattern/minLength/maxLength, no checks needed
  if (!schema.pattern && schema.minLength == null && schema.maxLength == null) {
    return errors;
  }

  const text = node.textContent?.trim() || "";

  // Pattern check — applies to any simple type, matched against lexical value
  if (schema.pattern && !fitsPattern(text, schema.pattern)) {
    errors.push({
      code: "PATTERN_MISMATCH",
      message: `Element <${schema.name}> does not match the pattern /${schema.pattern}/, found "${text}".`,
      element: schema.name,
    });
  }

  // The length of a list counts its items: validateType checks it
  const length = schema.listItemType ? undefined : valueLength(text, schema.type);
  if (length === undefined) return errors;

  // minLength
  if (schema.minLength != null && length < schema.minLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must be at least length ${schema.minLength}, found length ${length}.`,
      element: schema.name,
    });
  }

  // maxLength
  if (schema.maxLength != null && length > schema.maxLength) {
    errors.push({
      code: "RANGE_VIOLATION",
      message: `Element <${schema.name}> must be at most length ${schema.maxLength}, found length ${length}.`,
      element: schema.name,
    });
  }

  return errors;
};
