import { XSDChoice, XSDElement, XSDModelGroup, XSDPart } from "@lib/types/xsd.js";

type Occurrence = Pick<XSDModelGroup, "minOccurs" | "maxOccurs">;

const occursOnce = ({ minOccurs, maxOccurs }: Occurrence): boolean =>
  (minOccurs ?? 1) === 1 && (maxOccurs ?? 1) === 1;

/** What `inner` adds to the parts of `outer`: its own parts when the group around them changes nothing. */
export const nestIn = (outer: Partial<XSDModelGroup>, inner: XSDModelGroup): XSDPart[] =>
  occursOnce(inner) && !inner.isSequence === !outer.isSequence ? inner.parts : [inner];

/** The entry in `choices` for a group, or none when it holds no elements. */
export const toChoices = (group: XSDModelGroup, elements: XSDElement[]): XSDChoice[] => {
  if (elements.length === 0) return [];
  const { parts, ...rest } = group;
  return [
    { ...rest, elements, ...(parts.some((part) => typeof part === "object") ? { parts } : {}) },
  ];
};
