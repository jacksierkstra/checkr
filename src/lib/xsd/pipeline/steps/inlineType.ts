import { XSDElement } from "@lib/types/xsd.js";
import { PipelineStep } from "@lib/xsd/pipeline/pipeline.js";
import { ParseAttributesStep } from "./attributes.js";
import { ParseExtensionStep } from "./extension.js";
import { parseInlineSimpleType } from "./inlineSimpleType.js";
import { ParseNestedElementsStep } from "./nestedElement.js";
import { directXsdChildren } from "./ownNodes.js";
import { ParseRestrictionsStep } from "./restriction.js";
import { ParseSimpleContentStep } from "./simpleContent.js";

// Gets parseInlineType passed in, because importing it there would be a cycle
const nestedElements = new ParseNestedElementsStep(parseInlineType);
const extension = new ParseExtensionStep(nestedElements);

/** The steps that read a complexType, for global and nested nodes alike. */
export const complexTypeSteps: PipelineStep<Element, Partial<XSDElement>>[] = [
  new ParseAttributesStep(),
  nestedElements,
  new ParseRestrictionsStep(nestedElements),
  extension,
  new ParseSimpleContentStep(),
];

/** The type fields a nested element gets from the type it declares in place, simple or complex. */
export function parseInlineType(element: Element): Partial<XSDElement> {
  if (!directXsdChildren(element, "complexType")[0]) {
    return { ...parseInlineSimpleType(element), ...extension.execute(element) };
  }
  return Object.assign({}, ...complexTypeSteps.map((step) => step.execute(element)));
}
