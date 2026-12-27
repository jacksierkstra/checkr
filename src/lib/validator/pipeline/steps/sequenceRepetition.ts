import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";
import { XSDChoice, XSDElement } from "@lib/types/xsd.js";
import { directChildElements, matchesWithSubstitutes } from "@lib/validator/utils/schemaMatch.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;

/** Where a division of the children into repetitions stands: `count` children for the element at `index` */
interface Position {
  repetition: number;
  index: number;
  count: number;
}

const minOf = ({ minOccurs }: Occurrence): number => minOccurs ?? 1;
const maxOf = ({ maxOccurs }: Occurrence): number =>
  maxOccurs === "unbounded" ? Infinity : (maxOccurs ?? 1);
const allOptional = (elements: XSDElement[]): boolean => elements.every((el) => minOf(el) === 0);
const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);

/** Without a maximum, counting past the minimum changes nothing; stopping there keeps the positions few. */
const increment = (count: number, item: Occurrence): number =>
  maxOf(item) === Infinity ? Math.min(count + 1, Math.max(minOf(item), 1)) : count + 1;

const isComplete = ({ index, count }: Position, elements: XSDElement[]): boolean =>
  count >= minOf(elements[index]) && allOptional(elements.slice(index + 1));

/** Every position after `child`; more than one when the child fits in several places. */
const advance = (child: Element, position: Position, sequence: XSDChoice): Position[] => {
  const { elements } = sequence;
  const { repetition, index, count } = position;
  const current = elements[index];

  const enter = (from: number, inRepetition: number): Position[] =>
    elements.flatMap((el, i) =>
      i >= from &&
      maxOf(el) > 0 &&
      matchesWithSubstitutes(child, el) &&
      allOptional(elements.slice(from, i))
        ? [{ repetition: inRepetition, index: i, count: 1 }]
        : [],
    );

  const repeats = count < maxOf(current) && matchesWithSubstitutes(child, current);
  const restarts = repetition < maxOf(sequence) && isComplete(position, elements);
  return [
    ...(repeats ? [{ ...position, count: increment(count, current) }] : []),
    ...(count >= minOf(current) ? enter(index + 1, repetition) : []),
    ...(restarts ? enter(0, increment(repetition, sequence)) : []),
  ];
};

/** Whether some division gives complete repetitions, as many as allowed. A shared child may be left out. */
const canDivide = (
  children: Element[],
  sequence: XSDChoice,
  isShared: (child: Element) => boolean,
): boolean => {
  // A maximum that these children cannot exceed only adds positions to follow
  const loosen = <T extends Occurrence>(item: T): T =>
    maxOf(item) < children.length ? item : { ...item, maxOccurs: "unbounded" };
  const elements = sequence.elements.map(loosen);
  const loose = loosen({ ...sequence, elements });
  // Starts as if a repetition has just ended
  let positions: Position[] = [{ repetition: 0, index: elements.length - 1, count: Infinity }];
  for (const child of children) {
    const next = positions.flatMap((position) => advance(child, position, loose));
    if (isShared(child)) next.push(...positions);
    positions = [
      ...new Map(next.map((p) => [`${p.repetition} ${p.index} ${p.count}`, p])).values(),
    ];
  }
  return positions.some(
    (position) =>
      isComplete(position, elements) &&
      (position.repetition >= minOf(sequence) || allOptional(elements)),
  );
};

/** Why the children cannot be divided, judged by how many there are of each name. */
const explain = (children: Element[], sequence: XSDChoice): ValidationError[] => {
  const { elements } = sequence;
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
  const names = elements.map((el) => el.name).join(", ");
  return [
    {
      code: "SEQUENCE_VIOLATION",
      message: `Elements of the sequence [${names}] appear out of sequence order`,
    },
  ];
};

/** Checks each xs:sequence that has its own minOccurs or maxOccurs, one repetition at a time. */
export const validateSequenceRepetition: NodeValidationStep = (node, schema) => {
  const choices = schema.choices ?? [];
  return choices
    .filter((choice) => choice.isSequence && choice.elements.length > 0)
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
