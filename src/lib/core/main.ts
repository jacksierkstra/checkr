import { ValidationResult } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { Validator, ValidatorImpl } from "@lib/validator/validator.js";
import { XMLParser, XMLParserImpl } from "@lib/xml/parser.js";
import { XSDParser, XSDParserImpl } from "@lib/xsd/parser.js";

export class Checkr {
  private xmlParser: XMLParser;
  private xsdParser: XSDParser;
  private validator: Validator;

  /** Throws for another `xsdVersion` than "1.0", the default, or "1.1". Support for 1.1 is not complete. */
  constructor({ xsdVersion = "1.0" }: { xsdVersion?: XsdVersion } = {}) {
    if (xsdVersion !== "1.0" && xsdVersion !== "1.1")
      throw new RangeError(`xsdVersion must be "1.0" or "1.1", not ${JSON.stringify(xsdVersion)}.`);
    this.xmlParser = new XMLParserImpl();
    this.xsdParser = new XSDParserImpl(this.xmlParser, xsdVersion);
    this.validator = new ValidatorImpl(this.xmlParser, this.xsdParser);
  }

  public validate(xml: string, xsd: string): ValidationResult {
    return this.validator.validate(xml, xsd);
  }

  public validateAsync(xml: string, xsd: string): Promise<ValidationResult> {
    return this.validator.validateAsync(xml, xsd);
  }
}
