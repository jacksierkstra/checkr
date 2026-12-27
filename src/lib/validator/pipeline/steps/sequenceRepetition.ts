import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { XSDChoice, XSDElement, XSDPart } from "@lib/types/xsd.js";
import { directChildElements, matchesWithSubstitutes } from "@lib/validator/utils/schemaMatch.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;
/** Positions between the children: a part that starts at one of these can end at one of those */
type Positions = Set<number>;

const minOf = ({ minOccurs }: Occurrence): number => minOccurs ?? 1;
const maxOf = ({ maxOccurs }: Occurrence): number =>
  maxOccurs === "unbounded" ? Infinity : (maxOccurs ?? 1);
const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);

/** Whether the children fit the group, nested groups included. A shared child may be left out. */
const canDivide = (
  children: Element[],
  group: XSDChoice,
  isShared: (child: Element) => boolean,
): boolean => {
  const { elements } = group;
  const shared = children.map(isShared);

  const skipShared = (ends: number[]): Positions => {
    const reached: Positions = new Set();
    for (let end of ends) {
      while (!reached.has(end)) {
        reached.add(end);
        if (shared[end]) end++;
      }
    }
    return reached;
  };

  const once = (part: XSDPart, starts: Positions): Positions => {
    // The schema does not keep which children an xs:any takes; they are shared
    if (part === "any") return starts;
    if (typeof part === "number") {
      const fits = (at: number): boolean =>
        at < children.length && matchesWithSubstitutes(children[at], elements[part]);
      return skipShared([...starts].filter(fits).map((at) => at + 1));
    }
    if (part.isSequence) return part.parts.reduce((from, inner) => repeat(inner, from), starts);
    return new Set(part.parts.flatMap((inner) => [...repeat(inner, starts)]));
  };

  const repeat = (part: XSDPart, starts: Positions): Positions => {
    const occurrence = typeof part === "number" ? elements[part] : part === "any" ? {} : part;
    const max = maxOf(occurrence);
    const min = Math.min(minOf(occurrence), max);
    let ends = starts;
    for (let i = 0; i < min; i++) {
      const next = once(part, ends);
      // From here on another repetition changes nothing
      if (next.size === ends.size && [...next].every((end) => ends.has(end))) break;
      ends = next;
    }
    // An end reached before is of no use again: getting there took fewer repetitions
    const reached = new Set(ends);
    for (let i = min; i < max && ends.size > 0; i++) {
      ends = new Set([...once(part, ends)].filter((end) => !reached.has(end)));
      ends.forEach((end) => reached.add(end));
    }
    return reached;
  };

  const whole = { ...group, parts: group.parts ?? elements.map((_, index) => index) };
  return repeat(whole, skipShared([0])).has(children.length);
};

/** Why the children cannot be divided, judged by how many there are of each name. */
const explain = (children: Element[], sequence: XSDChoice): ValidationError[] => {
  const { elements } = sequence;
  const names = elements.map((el) => el.name).join(", ");
  if (!sequence.isSequence) {
    return [
      {
        code: "CHOICE_VIOLATION",
        message: `Choice error: The children fit no selection from [${names}].`,
      },
    ];
  }
  const misfit: ValidationError = {
    code: "SEQUENCE_VIOLATION",
    message: `The children do not fit the sequence [${names}], or appear out of order`,
  };
  // With a group nested in it, the number of each name does not tell what is wrong
  if (sequence.parts) return [misfit];
  const totals = [...new Set(elements.map((el) => el.name))].map((name) => {
    const same = elements.filter((el) => el.name === name);
    const count = children.filter((c) => same.some((el) => matchesWithSubstitutes(c, el))).length;
    return { name, count, min: sum(same.map(minOf)), max: sum(same.map(maxOf)) };
  });
  const begun = Math.max(
    ...totals.map(({ count, max }) => (count === 0 ? 0 : Math.max(1, Math.ceil(count / max)))),
  );
  const missing = totals.filter(({ count, min }) => count < begun * min);
  const [min, max] = [minOf(sequence), maxOf(sequence)];

  if (begun > max || (begun < min && missing.length === 0)) {
    return [
      {
        code: "OCCURRENCE_VIOLATION",
        message: `Sequence group must occur ${min}–${max === Infinity ? "∞" : max} times, but found ${begun}.`,
        expected: begun > max ? max : min,
        actual: begun,
      },
    ];
  }
  if (missing.length > 0) {
    return missing.map(({ name }) => ({
      code: "MISSING_REQUIRED_ELEMENT",
      message: `Element <${name}> is required in every repetition of its sequence but is missing.`,
      element: name,
    }));
  }
  return [misfit];
};

/** Checks each xs:sequence with its own minOccurs or maxOccurs, and each xs:choice with a group nested in it. */
export const validateSequenceRepetition: NodeValidationStep = (node, schema) => {
  const choices = schema.choices ?? [];
  return choices
    .filter((choice) => (choice.isSequence || choice.parts) && choice.elements.length > 0)
    .flatMap((sequence) => {
      const neighbours = [
        ...(schema.children ?? []),
        ...choices.filter((other) => other !== sequence).flatMap((other) => other.elements),
      ];
      // The schema does not keep where the sequence or an xs:any stands, so the child can belong to either
      const isShared = (child: Element): boolean =>
        neighbours.some((el) => matchesWithSubstitutes(child, el)) || schema.allowAnyChild === true;

      const children = directChildElements(node).filter((child) =>
        sequence.elements.some((el) => matchesWithSubstitutes(child, el)),
      );
      return canDivide(children, sequence, isShared) ? [] : explain(children, sequence);
    });
};
