import { ValidationError, ValidationResult } from "@lib/types/validation.js";
import { DocumentValidator } from "@lib/validator/documentValidator.js";
import { identifierErrors } from "@lib/validator/identifiers.js";
import { identityErrors } from "@lib/validator/identityConstraints.js";
import { XMLParser } from "@lib/xml/parser.js";
import { SchemaInvalidError, XSDParser } from "@lib/xsd/parser.js";

export interface Validator {
  validate(xml: string, xsd: string): ValidationResult;
  validateAsync(xml: string, xsd: string): Promise<ValidationResult>;
}

/** The parsed text, or the errors in it as values: a caller needs no `try` for bad input. */
const attempt = <T>(
  kind: string,
  parse: () => T,
): { parsed: T } | { errors: ValidationError[] } => {
  try {
    return { parsed: parse() };
  } catch (error) {
    if (error instanceof SchemaInvalidError) return { errors: error.errors };
    const reason = error instanceof Error ? error.message : String(error);
    return { errors: [{ code: "PARSE_ERROR", message: `${kind} parse error: ${reason}` }] };
  }
};

export class ValidatorImpl implements Validator {
  constructor(
    private xmlParser: XMLParser,
    private xsdParser: XSDParser,
  ) {}

  validate(xml: string, xsd: string): ValidationResult {
    const schema = attempt("XSD", () => this.xsdParser.parse(xsd));
    if ("errors" in schema) return { valid: false, errors: schema.errors };
    const doc = attempt("XML", () => this.xmlParser.parse(xml));
    if ("errors" in doc) return { valid: false, errors: doc.errors };

    // Programmer errors propagate from here: do not catch them
    const root = doc.parsed.documentElement;
    const validator = new DocumentValidator(schema.parsed, root);
    validator.validate();
    const { assessments, located } = validator;
    const errors = [
      ...validator.errors,
      ...identityErrors(root, schema.parsed, assessments, located),
      ...identifierErrors(assessments),
    ];
    return { valid: errors.length === 0, errors };
  }

  validateAsync(xml: string, xsd: string): Promise<ValidationResult> {
    return Promise.resolve(this.validate(xml, xsd));
  }
}
