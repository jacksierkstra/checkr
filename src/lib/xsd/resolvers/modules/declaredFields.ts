import { XSDElement } from "@lib/types/xsd.js";

/** What an element declares next to its type. The base type must not replace it. */
const DECLARATION_FIELDS = [
  "form",
  "block",
  "final",
  "nillable",
  "default",
  "fixed",
  "inAll",
  "hasInlineSimpleType",
] as const satisfies readonly (keyof XSDElement)[];

export const declaredFields = (element: XSDElement): Partial<XSDElement> =>
  Object.fromEntries(
    DECLARATION_FIELDS.filter((field) => element[field] !== undefined).map((field) => [
      field,
      element[field],
    ]),
  );
