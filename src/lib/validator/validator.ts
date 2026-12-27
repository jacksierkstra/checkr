import { ValidationError, ValidationResult } from "@lib/types/validation.js";
import { XMLDocument } from "@lib/types/xml.js";
import { XSDChoice, XSDElement, XSDSchema } from "@lib/types/xsd.js";
import {
  GlobalValidationPipeline,
  GlobalValidationPipelineImpl,
} from "@lib/validator/pipeline/global.js";
import {
  NodeValidationPipeline,
  NodeValidationPipelineImpl,
} from "@lib/validator/pipeline/node.js";
import { validateAttributes } from "@lib/validator/pipeline/steps/attributes.js";
import { validateElementFixed } from "@lib/validator/pipeline/steps/elementFixed.js";
import { validateAllChildren } from "@lib/validator/pipeline/steps/allChildren.js";
import { validateMixedContent } from "@lib/validator/pipeline/steps/mixedContent.js";
import { validateOccurrence } from "@lib/validator/pipeline/steps/occurence.js";
import { validateRequiredChildren } from "@lib/validator/pipeline/steps/requiredChildren.js";
import { validateType } from "@lib/validator/pipeline/steps/type.js";
import { validateAbstract } from "@lib/validator/pipeline/steps/abstract.js";
import { validateDerivationBlocked } from "@lib/validator/pipeline/steps/derivationBlocked.js";
import { validateRootElements } from "@lib/validator/pipeline/steps/rootElements.js";
import { validateUnexpectedElements } from "@lib/validator/pipeline/steps/unexpectedElements.js";
import { validateSequenceOrder } from "@lib/validator/pipeline/steps/sequenceOrder.js";
import { validateIdentityConstraints } from "@lib/validator/pipeline/steps/identityConstraints.js";
import { validateIdSemantics } from "@lib/validator/pipeline/steps/idSemantics.js";
import { resolveXsiType } from "@lib/validator/pipeline/steps/xsiType.js";
import { XMLParser } from "@lib/xml/parser.js";
import { XSDParser } from "@lib/xsd/parser.js";
import { ModularTypeReferenceResolver } from "@lib/xsd/resolvers/ModularTypeReferenceResolver.js";
import { directChildElements, matchesSchemaElement } from "@lib/validator/utils/schemaMatch.js";

/**
 * The members of a group to check one by one. Of a choice, only those with an inline simple type
 * (CK-015); validateChoice counts them, so their own occurrence is left open.
 */
const choiceMembers = (choice: XSDChoice): XSDElement[] =>
  choice.isSequence
    ? choice.elements
    : choice.elements
        .filter((el) => el.hasInlineSimpleType)
        .map((el) => ({ ...el, minOccurs: 0, maxOccurs: "unbounded" }));

/** How often the choice is made; the members of a sequence inside it are one selection, in their order. */
const countSelections = (node: Element, { elements, sequences = [] }: XSDChoice): number => {
  let previous: string | undefined;
  return directChildElements(node).filter((child) => {
    const name = elements.find((el) => matchesSchemaElement(child, el))?.name;
    const continues = sequences.some((members) => {
      const before = members.findIndex((member) => member.name === previous);
      return before >= 0 && members.findIndex((member) => member.name === name) > before;
    });
    previous = name;
    return name !== undefined && !continues;
  }).length;
};

export interface Validator {
  validate(xml: string, xsd: string): ValidationResult;
  validateAsync(xml: string, xsd: string): Promise<ValidationResult>;
}

export class ValidatorImpl implements Validator {
  private nodePipeline: NodeValidationPipeline;
  private globalPipeline: GlobalValidationPipeline;

  constructor(
    private xmlParser: XMLParser,
    private xsdParser: XSDParser,
  ) {
    // Node-level pipeline (type checks, attribute checks, etc.)
    this.nodePipeline = new NodeValidationPipelineImpl()
      .addStep(validateAbstract)
      .addStep(validateDerivationBlocked)
      .addStep(validateType)
      .addStep(validateElementFixed)
      .addStep(validateMixedContent)
      .addStep(validateAllChildren)
      .addStep(validateAttributes)
      .addStep(validateRequiredChildren)
      .addStep(validateUnexpectedElements)
      .addStep(validateSequenceOrder);

    // Global pipeline (occurrence checks, etc.)
    this.globalPipeline = new GlobalValidationPipelineImpl().addStep(validateOccurrence);
  }

  private validateElements(
    xmlDoc: XMLDocument,
    elements: XSDElement[],
    schema: XSDSchema,
  ): ValidationError[] {
    const errors: ValidationError[] = [];
    const elementsByName = new Map(elements.map((e) => [e.name.toLowerCase(), e]));

    // Check for unexpected root-level elements
    if (elements.length > 0) {
      Array.from(xmlDoc.childNodes).forEach((child) => {
        if (child.nodeType !== 1) return;
        const childEl = child as Element;
        const isDeclared = elements.some((schemaEl) => matchesSchemaElement(childEl, schemaEl));
        if (!isDeclared) {
          const name = (childEl.localName || childEl.tagName || "").toLowerCase();
          errors.push({
            code: "UNEXPECTED_ELEMENT",
            message: `Root element <${name}> is not declared in the schema.`,
            element: name,
          });
        }
      });
    }

    for (const schemaElement of elements) {
      // Only count direct children of the document root (not deep descendants).
      // getElementsByTagName would count every occurrence in the tree, producing
      // false OCCURRENCE_VIOLATION errors when the same element name appears at
      // multiple nesting levels.
      const nodes = Array.from(xmlDoc.childNodes).filter(
        (n): n is Element => n.nodeType === 1 && matchesSchemaElement(n as Element, schemaElement),
      );

      // Global checks (e.g., occurrence constraints) for this element
      const globalErrors = this.globalPipeline.execute(nodes, schemaElement);
      errors.push(...globalErrors);

      // Node-level checks for each instance of this element
      for (const node of nodes) {
        const nodeErrors = this.validateNode(node, schemaElement, schema, elementsByName);
        errors.push(...nodeErrors);
      }
    }

    return errors;
  }

  private validateNode(
    node: Element,
    schemaElement: XSDElement,
    schema: XSDSchema,
    elementsByName?: Map<string, XSDElement>,
  ): ValidationError[] {
    const errors: ValidationError[] = [];

    // Resolve xsi:type substitution if present on this node.
    // When valid, the declared schema is replaced with the fully-resolved substituted type
    // for all node-level checks. The global pipeline (occurrence counts) always uses the
    // declared schema so occurrence counts are unaffected.
    let effectiveSchema = schemaElement;
    const xsiResult = resolveXsiType(node, schemaElement, schema);
    if (xsiResult !== null) {
      if ("errors" in xsiResult) {
        return xsiResult.errors;
      }
      // Fully resolve the substituted type (walk extension/restriction chains).
      const resolver = new ModularTypeReferenceResolver(schema);
      effectiveSchema = resolver.execute(xsiResult.resolved);
    }

    // Node-level validation pipeline
    errors.push(...this.nodePipeline.execute(node, effectiveSchema));

    // If choices exist, validate them
    if (effectiveSchema.choices && effectiveSchema.choices.length > 0) {
      for (const choiceDef of effectiveSchema.choices) {
        errors.push(...this.validateChoice(node, choiceDef));
      }
    }

    // Recursively validate direct children only if they exist in the XML
    // The requiredChildren validation step already handles missing required children
    const allChildSchemas = [
      ...(effectiveSchema.children ?? []),
      ...(effectiveSchema.choices?.flatMap(choiceMembers) ?? []),
    ];
    if (allChildSchemas.length > 0) {
      const childrenErrors = allChildSchemas.flatMap((childSchema) => {
        const acceptedNames = new Set([
          ...(childSchema.allowedSubstitutes ?? []).map((s) => s.toLowerCase()),
        ]);
        const filtered = directChildElements(node).filter(
          (child) =>
            matchesSchemaElement(child, childSchema) ||
            acceptedNames.has((child.tagName || child.localName || "").toLowerCase()),
        );

        // Only validate children that exist in the document
        // Missing required children are handled by validateRequiredChildren
        return filtered.length > 0
          ? [
              ...this.globalPipeline.execute(filtered, childSchema),
              ...filtered.flatMap((childNode) => {
                // If this child is a substitute (different name), look up its own schema
                const childName = (childNode.localName || childNode.tagName || "").toLowerCase();
                const isSubstitute = childName !== childSchema.name.toLowerCase();
                const resolvedChildSchema =
                  isSubstitute && elementsByName
                    ? (elementsByName.get(childName) ?? childSchema)
                    : childSchema;
                return this.validateNode(childNode, resolvedChildSchema, schema, elementsByName);
              }),
            ]
          : [];
      });

      errors.push(...childrenErrors);
    }

    // xs:any processContents enforcement for wildcard child elements
    if (effectiveSchema.allowAnyChild) {
      const pc = effectiveSchema.anyProcessContents;
      if (pc === "strict" || pc === "lax") {
        for (const childEl of directChildElements(node)) {
          const childName = (childEl.localName || childEl.tagName || "").toLowerCase();
          const globalSchema = elementsByName?.get(childName);
          if (globalSchema) {
            errors.push(...this.validateNode(childEl, globalSchema, schema, elementsByName));
          } else if (pc === "strict") {
            errors.push({
              code: "UNEXPECTED_ELEMENT",
              message: `Element <${childName}> must be declared in the schema (processContents="strict").`,
              element: childName,
            });
          }
        }
      }
    }

    return errors;
  }

  private validateChoice(node: Element, choice: XSDChoice): ValidationError[] {
    const minOccurs = choice.minOccurs ?? 1;
    const maxOccurs = choice.maxOccurs ?? 1;

    if (choice.isSequence) {
      return this.validateSequenceGroup(node, choice.elements, minOccurs, maxOccurs);
    }

    const matches = countSelections(node, choice);

    const maxOk = maxOccurs === "unbounded" || matches <= maxOccurs;
    if (matches >= minOccurs && maxOk) return [];

    if (maxOccurs === 1 && minOccurs === 1) {
      return [
        {
          code: "CHOICE_VIOLATION",
          message: `Choice error: Expected exactly one of [${choice.elements.map((x) => x.name).join(", ")}], but found ${matches}.`,
        },
      ];
    }

    return [
      {
        code: "CHOICE_VIOLATION",
        message: `Choice error: Expected ${minOccurs}–${maxOccurs === "unbounded" ? "∞" : maxOccurs} selections from [${choice.elements.map((x) => x.name).join(", ")}], but found ${matches}.`,
      },
    ];
  }

  private validateSequenceGroup(
    node: Element,
    elements: XSDElement[],
    minOccurs: number,
    maxOccurs: number | "unbounded",
  ): ValidationError[] {
    const childEls = directChildElements(node);
    // Count how many times the first required element appears — this is the "group count"
    const firstRequired = elements.find((e) => (e.minOccurs ?? 1) >= 1);
    if (!firstRequired) return [];

    const groupCount = childEls.filter((c) => matchesSchemaElement(c, firstRequired)).length;

    const maxOk = maxOccurs === "unbounded" || groupCount <= maxOccurs;
    if (groupCount >= minOccurs && maxOk) return [];

    return [
      {
        code: "OCCURRENCE_VIOLATION",
        message: `Sequence group must occur ${minOccurs}–${maxOccurs === "unbounded" ? "∞" : maxOccurs} times, but found ${groupCount}.`,
        expected: minOccurs,
        actual: groupCount,
      },
    ];
  }

  validate(xml: string, xsd: string): ValidationResult {
    let schema: XSDSchema;
    let xmlDoc: XMLDocument;

    // Parse errors are returned as ValidationResult values
    try {
      schema = this.xsdParser.parse(xsd);
    } catch (error) {
      return {
        valid: false,
        errors: [
          {
            code: "PARSE_ERROR",
            message: `XSD parse error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      };
    }

    try {
      xmlDoc = this.xmlParser.parse(xml);
    } catch (error) {
      return {
        valid: false,
        errors: [
          {
            code: "PARSE_ERROR",
            message: `XML parse error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      };
    }

    // Programmer errors (bugs in pipeline steps) propagate — do NOT catch
    const rootElementErrors = validateRootElements(xmlDoc, schema);
    const elementErrors = this.validateElements(xmlDoc, schema.elements, schema);
    const identityErrors = validateIdentityConstraints(xmlDoc, schema);
    const idErrors = validateIdSemantics(xmlDoc, schema);
    const errors = [...rootElementErrors, ...elementErrors, ...identityErrors, ...idErrors];

    return { valid: errors.length === 0, errors };
  }

  validateAsync(xml: string, xsd: string): Promise<ValidationResult> {
    return Promise.resolve(this.validate(xml, xsd));
  }
}
