import { XSDChoice, XSDElement, XSDModelGroup, XSDPart } from "@lib/types/xsd.js";
import { matchesSchemaElement, matchesWithSubstitutes } from "@lib/validator/utils/schemaMatch.js";

type Occurrence = Pick<XSDElement, "minOccurs" | "maxOccurs">;
type Content = Pick<XSDElement, "children" | "choices">;

export const minOf = ({ minOccurs }: Occurrence): number => minOccurs ?? 1;
export const maxOf = ({ maxOccurs }: Occurrence): number =>
  maxOccurs === "unbounded" ? Infinity : (maxOccurs ?? 1);
export const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);

/** Case matters here, unlike in matchesSchemaElement: `a` and `A` may have different types. */
export const nameKey = ({ namespace, name }: XSDElement): string => `${namespace ?? ""}:${name}`;

/** The names that stand in more than one of the children and choices of a type. */
export const repeatedNames = ({ children = [], choices = [] }: Content): Set<string> => {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const elements of [...children.map((child) => [child]), ...choices.map((c) => c.elements)]) {
    const names = new Set(elements.map(nameKey));
    names.forEach((name) => (seen.has(name) ? repeated : seen).add(name));
  }
  return repeated;
};

/** Whether dividing the children over the choice checks it, instead of counting them. */
export const isDivided = (choice: XSDChoice, repeated: Set<string>): boolean =>
  choice.isSequence === true ||
  choice.parts !== undefined ||
  maxOf(choice) <= 1 ||
  choice.elements.some((el) => repeated.has(nameKey(el)));

/** How often a name can occur in a choice at most. */
const maxInChoice = ({ elements, ...choice }: XSDChoice, name: string): number => {
  const maxInPart = (part: XSDPart): number => {
    if (part === "any") return 0;
    if (typeof part === "object") return maxInGroup(part);
    return nameKey(elements[part]) === name ? maxOf(elements[part]) : 0;
  };
  const maxInGroup = (group: XSDModelGroup): number => {
    const inParts = group.parts.map(maxInPart);
    const once = group.isSequence ? sum(inParts) : Math.max(0, ...inParts);
    // Zero times unbounded is zero, not NaN
    return once === 0 || maxOf(group) === 0 ? 0 : once * maxOf(group);
  };
  return maxInGroup({ ...choice, parts: choice.parts ?? elements.map((_, index) => index) });
};

/** The occurrence of all declarations of a name together. A choice may always leave it out. */
const totalOccurrence = ({ children = [], choices = [] }: Content, name: string): Occurrence => {
  const same = children.filter((child) => nameKey(child) === name);
  const max = sum([...same.map(maxOf), ...choices.map((choice) => maxInChoice(choice, name))]);
  return { minOccurs: sum(same.map(minOf)), maxOccurs: max === Infinity ? "unbounded" : max };
};

/** The first of `declarations` for each name. A name that the type repeats gets its total occurrence. */
export const oncePerName = (declarations: XSDElement[], type: Content): XSDElement[] => {
  const repeated = repeatedNames(type);
  const byName = new Map<string, XSDElement>();
  for (const declaration of declarations) {
    const name = nameKey(declaration);
    if (byName.has(name)) continue;
    byName.set(
      name,
      repeated.has(name) ? { ...declaration, ...totalOccurrence(type, name) } : declaration,
    );
  }
  return [...byName.values()];
};

/**
 * The declaration of each child whose name the type repeats. They have the same type, but can differ in
 * `fixed` or `nillable`. A content model is unambiguous, so the first declaration with room is the one.
 */
export const declarationsByPosition = (
  nodes: Element[],
  type: Content,
): Map<Element, XSDElement> => {
  const { children = [], choices = [] } = type;
  const repeated = repeatedNames(type);
  const declarations = new Map<Element, XSDElement>();
  if (repeated.size === 0) return declarations;

  const inChoices = choices.flatMap((choice) => choice.elements);
  let at = 0;
  let count = 0;
  for (const node of nodes) {
    const hasRoom = (i: number): boolean => i > at || (i === at && count < maxOf(children[i]));
    const next = children.findIndex((el, i) => hasRoom(i) && matchesWithSubstitutes(node, el));
    if (next !== -1) {
      count = next === at ? count + 1 : 1;
      at = next;
    }
    const declaration = children[next] ?? inChoices.find((el) => matchesSchemaElement(node, el));
    if (
      declaration &&
      matchesSchemaElement(node, declaration) &&
      repeated.has(nameKey(declaration))
    ) {
      declarations.set(node, declaration);
    }
  }
  return declarations;
};
