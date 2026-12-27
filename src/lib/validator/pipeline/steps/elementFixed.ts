import { NodeValidationStep } from "@lib/types/validation.js";
import { normalizeValue } from "@lib/validator/builtinTypeCheck.js";
import { elementValue, isNil } from "@lib/validator/utils/elementValue.js";

export const validateElementFixed: NodeValidationStep = (node, schema) => {
  if (schema.fixed === undefined || isNil(node)) return [];

  const text = elementValue(node, schema);
  if (normalizeValue(text, schema) !== normalizeValue(schema.fixed, schema)) {
    return [
      {
        code: "TYPE_MISMATCH",
        message: `Element <${schema.name}> must have fixed value "${schema.fixed}", but found "${text}".`,
        element: schema.name,
        expected: schema.fixed,
        actual: text,
      },
    ];
  }
  return [];
};
