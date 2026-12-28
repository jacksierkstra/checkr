import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import {
  declarationsOf,
  directChildElements,
  matchesSchemaElement,
  matchesWithSubstitutes,
  wildcardsFor,
} from "@lib/validator/utils/schemaMatch.js";

/**
 * Validates that child elements of an XML node are all declared in the schema.
 * Only active when the type has a content model: an element, a choice or an xs:any. ValidatorImpl applies the
 * processContents of the xs:any.
 */
export const validateUnexpectedElements: NodeValidationStep = (node, schema) => {
  const declarations = declarationsOf(schema);
  if (declarations.length === 0 && !schema.choices?.length && !schema.wildcards) return [];

  const errors: ValidationError[] = [];

  directChildElements(node).forEach((childEl) => {
    const childName = (childEl.localName || childEl.tagName || "").toLowerCase();
    const matching = declarations.filter((declared) => matchesWithSubstitutes(childEl, declared));
    const blocked = matching.some(
      (declared) => declared.blockedSubstitutes && !matchesSchemaElement(childEl, declared),
    );
    if ((blocked || matching.length === 0) && wildcardsFor(childEl, schema).length > 0) return;
    if (blocked) {
      errors.push({
        code: "DERIVATION_BLOCKED",
        message: `Element <${childName}> is blocked from substituting its head element in <${schema.name}>.`,
        element: childName,
      });
      return;
    }
    if (childName && matching.length === 0) {
      errors.push({
        code: "UNEXPECTED_ELEMENT",
        message: `Element <${childName}> is not declared in the schema for <${schema.name}>${schema.wildcards ? ", and no xs:any accepts its namespace" : ""}.`,
        element: childName,
      });
    }
  });

  return errors;
};
