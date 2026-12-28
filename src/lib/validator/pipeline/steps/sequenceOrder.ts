import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { XSDElement } from "@lib/types/xsd.js";
import { canDivide } from "@lib/validator/pipeline/steps/sequenceRepetition.js";
import { nameKey, repeatedNames } from "@lib/validator/utils/repeatedNames.js";
import {
  directChildElements,
  matchesWithSubstitutes,
  wildcardsFor,
} from "@lib/validator/utils/schemaMatch.js";

/** For a type that repeats a name: only the position of a child tells which declaration it belongs to. */
const validateRepeatedNames = (node: Element, schema: XSDElement): ValidationError[] => {
  const elements = (schema.children ?? [])
    .filter((child) => !child.inAll)
    // validateRequiredChildren accepts that an element with a default is absent
    .map((child) => (child.default === undefined ? child : { ...child, minOccurs: 0 }));
  const children = directChildElements(node).filter((child) =>
    elements.some((el) => matchesWithSubstitutes(child, el)),
  );
  const inChoices = (schema.choices ?? []).flatMap((choice) => choice.elements);
  const isShared = (child: Element): boolean =>
    wildcardsFor(child, schema).length > 0 ||
    inChoices.some((el) => matchesWithSubstitutes(child, el));

  // validateRequiredChildren reports an empty element, unless it is nil
  if (children.length === 0 || canDivide(children, { isSequence: true, elements }, isShared)) {
    return [];
  }
  return [
    {
      code: "SEQUENCE_VIOLATION",
      message: `The children do not fit the sequence [${elements.map((el) => el.name).join(", ")}], or appear out of order`,
    },
  ];
};

export const validateSequenceOrder: NodeValidationStep = (
  node: Element,
  schema: XSDElement,
): ReturnType<NodeValidationStep> => {
  if (!schema.children || schema.children.length === 0) return [];

  const repeated = repeatedNames(schema);
  if (schema.children.some((child) => !child.inAll && repeated.has(nameKey(child)))) {
    return validateRepeatedNames(node, schema);
  }

  // Build index map only from sequence-ordered children (skip xs:all members)
  const schemaIndexMap = new Map<string, number>();
  schema.children
    .filter((child) => !child.inAll)
    .forEach((child, i) =>
      schemaIndexMap.set(`${child.namespace ?? ""}:${child.name.toLowerCase()}`, i),
    );

  if (schemaIndexMap.size === 0) return [];

  const xmlChildren = directChildElements(node);

  let lastSchemaIndex = -1;
  for (const child of xmlChildren) {
    const key = `${child.namespaceURI ?? ""}:${(child.localName ?? child.nodeName).toLowerCase()}`;
    const schemaIndex = schemaIndexMap.get(key);
    if (schemaIndex === undefined) continue;
    if (schemaIndex < lastSchemaIndex) {
      return [
        {
          code: "SEQUENCE_VIOLATION",
          message: `Element '${child.localName ?? child.nodeName}' appears out of sequence order`,
        },
      ];
    }
    lastSchemaIndex = schemaIndex;
  }

  return [];
};
