import { ValidationError } from "@lib/types/validation.js";
import { XMLDocument } from "@lib/types/xml.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { XMLParser } from "@lib/xml/parser.js";
import { Alternatives } from "@lib/xsd/checks/alternatives.js";
import { Assertions } from "@lib/xsd/checks/assertions.js";
import { AttributeUses, checkAttributes } from "@lib/xsd/checks/attributeUses.js";
import { checkContentModels } from "@lib/xsd/checks/contentModels.js";
import { checkCycles } from "@lib/xsd/checks/cycles.js";
import { Definitions } from "@lib/xsd/checks/definitions.js";
import { checkDerivations } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes, checkFacets } from "@lib/xsd/checks/facets.js";
import { checkExclusions } from "@lib/xsd/checks/exclusions.js";
import { checkIdentityConstraints } from "@lib/xsd/checks/identityConstraints.js";
import { checkNames } from "@lib/xsd/checks/names.js";
import { checkNotations } from "@lib/xsd/checks/notations.js";
import { checkRestrictions } from "@lib/xsd/checks/restrictions.js";
import { checkStructure } from "@lib/xsd/checks/structure.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import { checkDeclarations } from "@lib/xsd/checks/values.js";
import { Schema } from "@lib/xsd/schema.js";
import { normalizeBuiltinNames } from "@lib/xsd/utils/builtinNames.js";
import { removeExcludedNodes } from "@lib/xsd/utils/conditionalInclusion.js";

export interface XSDParser {
  /** Throws a SchemaInvalidError for a schema that breaks a rule of XSD, and another Error for one that cannot be read. */
  parse(xsd: string): Schema;
}

export class SchemaInvalidError extends Error {
  constructor(readonly errors: ValidationError[]) {
    super(errors.map(({ message }) => message).join("\n"));
  }
}

const throwIfAny = (...found: ValidationError[][]): void => {
  const errors = found.flat();
  if (errors.length > 0) throw new SchemaInvalidError(errors);
};

export class XSDParserImpl implements XSDParser {
  constructor(
    private xmlParser: XMLParser,
    private xsdVersion: XsdVersion,
  ) {}

  parse(xsd: string): Schema {
    const doc = this.xmlParser.parse(xsd);
    if (!doc.documentElement) throw new Error("Invalid XML: No document element found.");
    throwIfAny(removeExcludedNodes(doc, this.xsdVersion));
    return this.read(doc);
  }

  /** Throws the mistakes in the schema (ADR-034). Each group of checks relies on it that those before found nothing. */
  private read(doc: XMLDocument): Schema {
    const root = doc.documentElement;
    throwIfAny(checkStructure(root, this.xsdVersion), checkNames(root, this.xsdVersion));

    normalizeBuiltinNames(doc);
    const definitions = new Definitions([root], this.xsdVersion);
    throwIfAny(checkCycles(definitions));
    const assertions = new Assertions(definitions);
    throwIfAny(
      checkIdentityConstraints(definitions),
      checkExclusions(definitions),
      assertions.errors,
    );
    throwIfAny(checkDerivations(definitions));
    const simpleTypes = new SimpleTypes(definitions, assertions);
    throwIfAny(checkFacets(definitions, simpleTypes));
    throwIfAny(checkNotations(definitions, simpleTypes));
    throwIfAny(checkDeclarations(definitions, simpleTypes));
    const attributeUses = new AttributeUses(definitions, simpleTypes);
    throwIfAny(checkAttributes(definitions, attributeUses));
    const substitutions = new Substitutions(definitions);
    const alternatives = new Alternatives(definitions, assertions);
    throwIfAny(checkContentModels(definitions, substitutions, alternatives));
    throwIfAny(checkRestrictions(definitions, simpleTypes, substitutions, alternatives));
    return new Schema({
      definitions,
      simpleTypes,
      substitutions,
      attributeUses,
      assertions,
      alternatives,
    });
  }
}
