import { ValidationError } from "@lib/types/validation.js";
import { XSDSchema } from "@lib/types/xsd.js";

export interface XSDParser {
  /** Throws a SchemaInvalidError for a schema that breaks a rule of XSD, and another Error for one that cannot be read. */
  parse(xsd: string): XSDSchema;
}

export class SchemaInvalidError extends Error {
  constructor(readonly errors: ValidationError[]) {
    super(errors.map(({ message }) => message).join("\n"));
  }
}
