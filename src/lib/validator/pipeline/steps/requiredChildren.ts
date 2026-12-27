import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { directChildElements, matchesWithSubstitutes } from "@lib/validator/utils/schemaMatch.js";

const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

export const validateRequiredChildren: NodeValidationStep = (xmlNode, schemaElement) => {
  const errors: ValidationError[] = [];

  // Skip required children check when element is explicitly nil
  const isNil =
    xmlNode.getAttributeNS(XSI_NAMESPACE, "nil") === "true" ||
    xmlNode.getAttribute("xsi:nil") === "true";
  if (isNil) return errors;

  if (!schemaElement.children) return errors;

  const childrenElements = directChildElements(xmlNode);

  const hasOptionalAll = schemaElement.children.some(
    (childDef) =>
      childDef.optionalAll &&
      childrenElements.some((child) => matchesWithSubstitutes(child, childDef)),
  );

  for (const childDef of schemaElement.children) {
    if (childDef.optionalAll && !hasOptionalAll) continue;
    const minOccurs = childDef.minOccurs ?? 1; // Default to 1 if not specified
    const matchingChildren = childrenElements.filter((child) =>
      matchesWithSubstitutes(child, childDef),
    );

    if (matchingChildren.length < minOccurs) {
      // If the element is absent but has a default, treat it as present
      if (matchingChildren.length === 0 && childDef.default !== undefined) continue;
      errors.push({
        code: "MISSING_REQUIRED_ELEMENT",
        message: `Element <${childDef.name}> is required inside <${schemaElement.name}> but ${matchingChildren.length === 0 ? "is missing" : "has insufficient occurrences"}.`,
        element: childDef.name,
      });
    }
  }

  return errors;
};
