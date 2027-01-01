import { ResolveSchema } from "@lib/types/resolveSchema.js";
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
import { SchemaLoader } from "@lib/xsd/documents.js";
import { Schema } from "@lib/xsd/schema.js";
import { throwIfAny } from "@lib/xsd/schemaErrors.js";
import { normalizeBuiltinNames } from "@lib/xsd/utils/builtinNames.js";

export interface XSDParser {
  /** Throws a SchemaInvalidError for a schema that breaks a rule of XSD, and another Error for one that cannot be read, such as a ResolverError. */
  parse(xsd: string): Schema;
}

export class XSDParserImpl implements XSDParser {
  private loader: SchemaLoader;

  constructor(
    xmlParser: XMLParser,
    private xsdVersion: XsdVersion,
    resolveSchema?: ResolveSchema,
  ) {
    this.loader = new SchemaLoader(xmlParser, xsdVersion, resolveSchema);
  }

  /** Throws the mistakes in the schema (ADR-034). Each group of checks relies on it that those before found nothing. */
  parse(xsd: string): Schema {
    const { documents, errors } = this.loader.load(xsd);
    const { roots } = documents;
    throwIfAny(
      errors,
      roots.flatMap((root) => checkStructure(root, this.xsdVersion)),
      checkNames(documents, this.xsdVersion),
    );

    roots.forEach((root) => normalizeBuiltinNames(root.ownerDocument));
    const definitions = new Definitions(documents, this.xsdVersion);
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
