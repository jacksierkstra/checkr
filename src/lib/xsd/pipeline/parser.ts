import { ValidationError } from "@lib/types/validation.js";
import { XMLDocument } from "@lib/types/xml.js";
import { XSDElement, XSDAttribute, XSDSchema } from "@lib/types/xsd.js";
import { XMLParser } from "@lib/xml/parser.js";
import { SchemaInvalidError, XSDParser } from "@lib/xsd/parser.js";
import { checkAttributes } from "@lib/xsd/checks/attributeUses.js";
import { checkContentModels } from "@lib/xsd/checks/contentModels.js";
import { checkRestrictions } from "@lib/xsd/checks/restrictions.js";
import { Substitutions } from "@lib/xsd/checks/substitutions.js";
import { checkCycles } from "@lib/xsd/checks/cycles.js";
import { Definitions } from "@lib/xsd/checks/definitions.js";
import { checkDerivations } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes, checkFacets } from "@lib/xsd/checks/facets.js";
import { checkIdentityConstraints } from "@lib/xsd/checks/identityConstraints.js";
import { checkNames } from "@lib/xsd/checks/names.js";
import { checkNotations } from "@lib/xsd/checks/notations.js";
import { checkStructure } from "@lib/xsd/checks/structure.js";
import { checkDeclarations } from "@lib/xsd/checks/values.js";
import { ElementAssembler } from "@lib/xsd/pipeline/elementAssembler.js";
import { Pipeline, PipelineImpl } from "@lib/xsd/pipeline/pipeline.js";
import { ParseAttributesStep } from "@lib/xsd/pipeline/steps/attributes.js";
import { ParseDerivationStep } from "@lib/xsd/pipeline/steps/derivation.js";
import { ParseEnumerationStep } from "@lib/xsd/pipeline/steps/enumeration.js";
import { complexTypeSteps } from "@lib/xsd/pipeline/steps/inlineType.js";
import { ParseIdentityConstraintsStep } from "@lib/xsd/pipeline/steps/identityConstraints.js";
import { ParseRootElementStep } from "@lib/xsd/pipeline/steps/rootElement.js";
import { ParseListStep } from "@lib/xsd/pipeline/steps/list.js";
import { ParseUnionStep } from "@lib/xsd/pipeline/steps/union.js";
import { ModularTypeReferenceResolver } from "@lib/xsd/resolvers/ModularTypeReferenceResolver.js";
import { SubstitutionGroupResolver } from "@lib/xsd/resolvers/SubstitutionGroupResolver.js";
import { LIST_TYPE, builtinBase } from "@lib/xsd/utils/builtinBase.js";
import { normalizeBuiltinNames } from "@lib/xsd/utils/builtinNames.js";
import { removeExcludedNodes } from "@lib/xsd/utils/conditionalInclusion.js";
import { DocumentExtractor } from "@lib/xsd/utils/documentExtractor.js";

export class XSDPipelineParserImpl implements XSDParser {
  private pipeline: Pipeline<Element, Partial<XSDElement>>;
  private assembler: ElementAssembler;

  constructor(private xmlParser: XMLParser) {
    this.pipeline = new PipelineImpl<Element, Partial<XSDElement>>();
    [
      new ParseRootElementStep(),
      new ParseIdentityConstraintsStep(),
      new ParseEnumerationStep(),
      ...complexTypeSteps,
      new ParseListStep(),
      new ParseUnionStep(),
      new ParseDerivationStep(),
    ].forEach((step) => this.pipeline.addStep(step));
    this.assembler = new ElementAssembler();
  }

  parse(xsd: string): XSDSchema {
    const extractor = new DocumentExtractor(this.xmlParser);
    const doc = extractor.parseDocument(xsd);

    if (!doc.documentElement) {
      throw new Error("Invalid XML: No document element found.");
    }

    removeExcludedNodes(doc);
    this.check(doc);
    const schemaNodes = extractor.extractTopLevelSchemaNodes(doc.documentElement);

    // Separate global elements and global complexTypes.
    const elementNodes = schemaNodes.filter((node) => node.localName === "element");
    const complexTypeNodes = schemaNodes.filter((node) => node.localName === "complexType");
    const simpleTypeNodes = schemaNodes.filter((node) => node.localName === "simpleType");
    const groupNodes = schemaNodes.filter((node) => node.localName === "group");
    const attributeGroupNodes = schemaNodes.filter((node) => node.localName === "attributeGroup");
    const globalAttributeNodes = schemaNodes.filter((node) => node.localName === "attribute");

    // Process global elements via your pipeline.
    const elementPartials = elementNodes.map((el) => this.pipeline.execute(el));
    const elementsMerged = this.assembler.mergePartialElements(elementPartials);
    const validElements = this.assembler.filterValidElements(elementsMerged);

    // Process global complexTypes using the same pipeline (or a similar one)
    // so that we capture the definitions. Assume they share similar structure.
    const typePartials = complexTypeNodes.map((el) => this.pipeline.execute(el));
    const typesMerged = this.assembler.mergePartialElements(typePartials);
    // Create a map keyed by name (if available)
    const typesMap: { [key: string]: XSDElement } = {};
    typesMerged
      .filter((t): t is XSDElement => t.name !== undefined)
      .forEach((typeDef) => {
        typesMap[typeDef.name] = typeDef;
      });

    // Process global simpleTypes — pipeline resolves their restriction/facets.
    const simpleTypePartials = simpleTypeNodes.map((el) => this.pipeline.execute(el));
    const simpleTypesMerged = this.assembler.mergePartialElements(simpleTypePartials);
    simpleTypesMerged
      .filter((t): t is XSDElement => t.name !== undefined)
      .forEach((typeDef) => {
        typesMap[typeDef.name] = typeDef;
      });

    const groupPartials = groupNodes.map((el) => this.pipeline.execute(el));
    const groupsMerged = this.assembler.mergePartialElements(groupPartials);
    const groupsMap: { [key: string]: XSDElement } = {};
    groupsMerged
      .filter((group): group is XSDElement => group.name !== undefined)
      .forEach((groupDef) => {
        groupsMap[groupDef.name] = groupDef;
      });

    const attributeGroupPartials = attributeGroupNodes.map((el) => this.pipeline.execute(el));
    const attributeGroupsMerged = this.assembler.mergePartialElements(attributeGroupPartials);
    const attributeGroupsMap: { [key: string]: XSDElement } = {};
    attributeGroupsMerged
      .filter((group): group is XSDElement => group.name !== undefined)
      .forEach((groupDef) => {
        attributeGroupsMap[groupDef.name] = groupDef;
      });

    const attrParser = new ParseAttributesStep();
    const globalAttributesMap: { [name: string]: XSDAttribute } = {};
    for (const attrNode of globalAttributeNodes) {
      const parsed = attrParser.parseAttribute(attrNode);
      if (parsed && parsed.name) {
        globalAttributesMap[parsed.name] = parsed;
      }
    }

    // Parse xs:notation declarations — capture notation names for NOTATION type validation.
    const notationNodes = schemaNodes.filter((node) => node.localName === "notation");
    const notations: string[] = notationNodes
      .map((node) => node.getAttribute("name"))
      .filter((name): name is string => name !== null && name !== "");

    const targetNamespace = doc.documentElement.getAttribute("targetNamespace") || undefined;
    const elementFormDefault =
      (doc.documentElement.getAttribute("elementFormDefault") as "qualified" | "unqualified") ||
      "unqualified";
    const attributeFormDefault =
      (doc.documentElement.getAttribute("attributeFormDefault") as "qualified" | "unqualified") ||
      "unqualified";
    const blockDefault = doc.documentElement.getAttribute("blockDefault") || undefined;
    const namespacedElements = targetNamespace
      ? this.assembler.applyNamespace(validElements, targetNamespace)
      : validElements;

    const schema: XSDSchema = {
      targetNamespace,
      elementFormDefault,
      attributeFormDefault,
      blockDefault,
      elements: namespacedElements,
      types: typesMap,
      groups: groupsMap,
      attributeGroups: attributeGroupsMap,
      globalAttributes: globalAttributesMap,
      ...(notations.length > 0 ? { notations } : {}),
    };

    // Resolve type references now that we have global types available.
    const resolver = new ModularTypeReferenceResolver(schema);
    const resolvedElements = resolver.resolve();

    // Build substitution group map and enrich resolved elements
    const subGroupResolver = new SubstitutionGroupResolver();
    const subGroupMap = subGroupResolver.buildMap(validElements, targetNamespace);
    const enrichedElements = subGroupResolver.enrichElements(resolvedElements, subGroupMap);

    const namespaceAppliedElements = this.applyNamespaces(enrichedElements, schema);
    const namespaceAppliedTypes = this.applyNamespacesOnMap(typesMap, schema);
    const namespaceAppliedGroups = this.applyNamespacesOnMap(groupsMap, schema);
    const namespaceAppliedAttributeGroups = this.applyNamespacesOnMap(attributeGroupsMap, schema);

    // An xsi:type is resolved during validation, against these declarations
    const namespaceAppliedGlobalAttributes = Object.fromEntries(
      Object.entries(globalAttributesMap).map(([name, attr]) => [
        name,
        this.applyNamespaceToAttribute(attr, schema, true),
      ]),
    );

    return {
      ...schema,
      globalAttributes: namespaceAppliedGlobalAttributes,
      elements: namespaceAppliedElements,
      types: namespaceAppliedTypes,
      groups: namespaceAppliedGroups,
      attributeGroups: namespaceAppliedAttributeGroups,
    };
  }

  /** Throws the mistakes in the schema (ADR-034). Each group of checks relies on it that those before found nothing. */
  private check(doc: XMLDocument): void {
    const root = doc.documentElement;
    const run = (...found: ValidationError[][]): void => {
      const errors = found.flat();
      if (errors.length > 0) throw new SchemaInvalidError(errors);
    };
    run(checkStructure(root), checkNames(root));

    normalizeBuiltinNames(doc);
    const definitions = new Definitions(root);
    const simpleTypes = new SimpleTypes(definitions);
    run(checkCycles(definitions));
    run(checkIdentityConstraints(definitions));
    run(checkDerivations(definitions));
    run(checkFacets(definitions, simpleTypes));
    run(checkNotations(definitions, simpleTypes));
    run(checkDeclarations(definitions, simpleTypes));
    run(checkAttributes(definitions, simpleTypes));
    const substitutions = new Substitutions(definitions);
    run(checkContentModels(definitions, substitutions));
    run(checkRestrictions(definitions, simpleTypes, substitutions));
  }

  private applyNamespaces(elements: XSDElement[], schema: XSDSchema): XSDElement[] {
    return elements.map((element) => this.applyNamespaceToElement(element, schema, true));
  }

  private applyNamespacesOnMap(
    items: { [key: string]: XSDElement },
    schema: XSDSchema,
  ): { [key: string]: XSDElement } {
    return Object.fromEntries(
      Object.entries(items).map(([key, value]) => [
        key,
        this.applyNamespaceToElement(value, schema, true),
      ]),
    );
  }

  private applyNamespaceToElement(
    element: XSDElement,
    schema: XSDSchema,
    isTopLevel: boolean,
  ): XSDElement {
    const resolved: XSDElement = { ...element };
    if (resolved.block === undefined && schema.blockDefault) {
      resolved.block = schema.blockDefault;
    }
    const effectiveForm =
      resolved.form ?? (isTopLevel ? "qualified" : (schema.elementFormDefault ?? "unqualified"));
    resolved.namespace = this.resolveNamespace(effectiveForm, schema.targetNamespace, isTopLevel);

    // Propagate schema-level notation declarations so validators can access them
    if (schema.notations && schema.notations.length > 0) {
      resolved.notations = schema.notations;
    }

    if (resolved.attributes) {
      resolved.attributes = resolved.attributes.map((attr) =>
        this.applyNamespaceToAttribute(attr, schema, false),
      );
    }

    if (resolved.children) {
      resolved.children = resolved.children.map((child) =>
        this.applyNamespaceToElement(child, schema, false),
      );
    }

    if (resolved.choices) {
      resolved.choices = resolved.choices.map((choice) => ({
        ...choice,
        elements: choice.elements.map((child) =>
          this.applyNamespaceToElement(child, schema, false),
        ),
      }));
    }

    if (resolved.extension) {
      resolved.extension = {
        ...resolved.extension,
        attributes: resolved.extension.attributes?.map((attr) =>
          this.applyNamespaceToAttribute(attr, schema, false),
        ),
        children: resolved.extension.children?.map((child) =>
          this.applyNamespaceToElement(child, schema, false),
        ),
        choices: resolved.extension.choices?.map((choice) => ({
          ...choice,
          elements: choice.elements.map((child) =>
            this.applyNamespaceToElement(child, schema, false),
          ),
        })),
      };
    }

    if (resolved.restriction) {
      resolved.restriction = {
        ...resolved.restriction,
        attributes: resolved.restriction.attributes?.map((attr) =>
          this.applyNamespaceToAttribute(attr, schema, false),
        ),
        children: resolved.restriction.children?.map((child) =>
          this.applyNamespaceToElement(child, schema, false),
        ),
        choices: resolved.restriction.choices?.map((choice) => ({
          ...choice,
          elements: choice.elements.map((child) =>
            this.applyNamespaceToElement(child, schema, false),
          ),
        })),
      };
    }

    return resolved;
  }

  private applyNamespaceToAttribute(
    attr: XSDAttribute,
    schema: XSDSchema,
    isTopLevel: boolean,
  ): XSDAttribute {
    const resolved = { ...attr };
    if (attr.listItemType) {
      resolved.measuredAs = LIST_TYPE;
    } else if (attr.type) {
      resolved.measuredAs = builtinBase(attr.type, schema.types);
    }
    const effectiveForm =
      resolved.form ?? (isTopLevel ? "qualified" : (schema.attributeFormDefault ?? "unqualified"));
    resolved.namespace = this.resolveNamespace(effectiveForm, schema.targetNamespace, isTopLevel);
    return resolved;
  }

  private resolveNamespace(
    form: "qualified" | "unqualified",
    targetNamespace: string | undefined,
    isTopLevel: boolean,
  ): string | undefined {
    if (!targetNamespace) return undefined;
    if (isTopLevel) return targetNamespace;
    return form === "qualified" ? targetNamespace : undefined;
  }
}
