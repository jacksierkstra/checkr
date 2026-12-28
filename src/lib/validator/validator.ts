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
import { validateSequenceRepetition } from "@lib/validator/pipeline/steps/sequenceRepetition.js";
import { validateIdentityConstraints } from "@lib/validator/pipeline/steps/identityConstraints.js";
import { validateIdSemantics } from "@lib/validator/pipeline/steps/idSemantics.js";
import { resolveXsiType } from "@lib/validator/pipeline/steps/xsiType.js";
import { XMLParser } from "@lib/xml/parser.js";
import { SchemaInvalidError, XSDParser } from "@lib/xsd/parser.js";
import {
  declarationsByPosition,
  isDivided,
  oncePerName,
  repeatedNames,
} from "@lib/validator/utils/repeatedNames.js";
import {
  declarationsOf,
  directChildElements,
  matchesSchemaElement,
  matchesWithSubstitutes,
  wildcardsFor,
} from "@lib/validator/utils/schemaMatch.js";

/** The alternatives of a choice, to check one by one. The choice counts them, so their own occurrence is open. */
const choiceMembers = (choice: XSDChoice): XSDElement[] =>
  choice.elements.map((el) => ({ ...el, minOccurs: 0, maxOccurs: "unbounded" }));

/** What an xs:any validates a child against: a global element, or else the type in the xsi:type of the child. */
const globalDeclaration = (child: Element, schema: XSDSchema): XSDElement | undefined => {
  const element = schema.elements.find(
    (el) => el.name === child.localName && matchesSchemaElement(child, el),
  );
  if (element) return element;
  const anyType = { name: child.localName, type: "xs:anyType", complexContent: true, mixed: true };
  const { declaration } = resolveXsiType(child, anyType, schema);
  return declaration === anyType ? undefined : anyType;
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
      .addStep(validateSequenceOrder)
      .addStep(validateSequenceRepetition);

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

    // Occurrence counts (the global pipeline) always use the declared schema, whatever xsi:type says.
    const { declaration: effectiveSchema, errors: xsiTypeErrors } = resolveXsiType(
      node,
      schemaElement,
      schema,
    );
    if (xsiTypeErrors.length > 0) return xsiTypeErrors;

    // Node-level validation pipeline
    errors.push(...this.nodePipeline.execute(node, effectiveSchema));

    // If choices exist, validate them
    if (effectiveSchema.choices && effectiveSchema.choices.length > 0) {
      const repeated = repeatedNames(effectiveSchema);
      for (const choiceDef of effectiveSchema.choices.filter(
        // validateSequenceRepetition checks the others
        (choice) => !isDivided(choice, repeated),
      )) {
        errors.push(...this.validateChoice(node, choiceDef));
      }
    }

    // Recursively validate direct children only if they exist in the XML
    // The requiredChildren validation step already handles missing required children
    const allChildSchemas = oncePerName(
      [
        ...(effectiveSchema.children ?? []),
        ...(effectiveSchema.choices?.flatMap(choiceMembers) ?? []),
      ],
      effectiveSchema,
    );
    if (allChildSchemas.length > 0) {
      const byPosition = declarationsByPosition(directChildElements(node), effectiveSchema);
      const childrenErrors = allChildSchemas.flatMap((childSchema) => {
        const filtered = directChildElements(node).filter((child) =>
          matchesWithSubstitutes(child, childSchema),
        );

        // Only validate children that exist in the document
        // Missing required children are handled by validateRequiredChildren
        return filtered.length > 0
          ? [
              ...this.globalPipeline.execute(filtered, childSchema),
              ...filtered.flatMap((childNode) => {
                // If this child is a substitute, look up its own schema
                const childName = (childNode.localName || childNode.tagName || "").toLowerCase();
                const isSubstitute = !matchesSchemaElement(childNode, childSchema);
                const resolvedChildSchema =
                  isSubstitute && elementsByName
                    ? (elementsByName.get(childName) ?? childSchema)
                    : (byPosition.get(childNode) ?? childSchema);
                return this.validateNode(childNode, resolvedChildSchema, schema, elementsByName);
              }),
            ]
          : [];
      });

      errors.push(...childrenErrors);
    }

    errors.push(...this.validateWildcardChildren(node, effectiveSchema, schema, elementsByName));

    return errors;
  }

  /** Applies the processContents of each xs:any. validateUnexpectedElements reports a child that none accepts. */
  private validateWildcardChildren(
    node: Element,
    parent: XSDElement,
    schema: XSDSchema,
    elementsByName?: Map<string, XSDElement>,
  ): ValidationError[] {
    const declared = declarationsOf(parent);
    return directChildElements(node).flatMap((child) => {
      const wildcards = wildcardsFor(child, parent);
      const accepts = (value: string) =>
        wildcards.some(({ processContents }) => processContents === value);
      if (wildcards.length === 0 || accepts("skip")) return [];
      if (declared.some((el) => matchesWithSubstitutes(child, el))) return [];

      const declaration = globalDeclaration(child, schema);
      if (declaration) return this.validateNode(child, declaration, schema, elementsByName);
      // Only the target namespace is known in full: an xs:import is not loaded (ADR-009)
      const isKnown = (child.namespaceURI ?? "") === (schema.targetNamespace ?? "");
      if (accepts("lax") || !isKnown) return [];
      return [
        {
          code: "UNEXPECTED_ELEMENT",
          message: `Element <${child.localName}> must be declared in the schema (processContents="strict").`,
          element: child.localName,
        },
      ];
    });
  }

  /** For a choice that may repeat: the occurrence of an alternative itself does not limit it then. */
  private validateChoice(node: Element, choice: XSDChoice): ValidationError[] {
    const minOccurs = choice.minOccurs ?? 1;
    const maxOccurs = choice.maxOccurs ?? 1;

    const matches = directChildElements(node).filter((child) =>
      choice.elements.some((el) => matchesWithSubstitutes(child, el)),
    ).length;

    const maxOk = maxOccurs === "unbounded" || matches <= maxOccurs;
    if (matches >= minOccurs && maxOk) return [];

    return [
      {
        code: "CHOICE_VIOLATION",
        message: `Choice error: Expected ${minOccurs}–${maxOccurs === "unbounded" ? "∞" : maxOccurs} selections from [${choice.elements.map((x) => x.name).join(", ")}], but found ${matches}.`,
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
      if (error instanceof SchemaInvalidError) return { valid: false, errors: error.errors };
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
