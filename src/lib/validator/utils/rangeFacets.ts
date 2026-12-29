import { XSDFacets } from "@lib/types/xsd.js";
import { primitiveOf } from "@lib/xsd/utils/builtinBase.js";
import { isBuiltinType, isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";
import { compareValues } from "@lib/xsd/utils/compareValues.js";

interface RangeFault {
  /** What the value must be, such as "less than" */
  relation: string;
  limit: string;
}

/** For each limit, what must hold for the order of the value and the limit. */
const LIMITS = [
  ["minInclusive", "greater than or equal to", (order: number) => order >= 0],
  ["maxInclusive", "less than or equal to", (order: number) => order <= 0],
  ["minExclusive", "greater than", (order: number) => order > 0],
  ["maxExclusive", "less than", (order: number) => order < 0],
] as const;

/**
 * The limits that a normalised value does not keep to. The only check of these: elements and attributes both
 * use it. A value without a certain order, such as NaN, is outside every limit. A value that the built-in
 * type does not accept has no order at all: that is another mistake.
 */
export function rangeFaults(
  text: string,
  type: string | undefined,
  facets: XSDFacets,
): RangeFault[] {
  if (!type || !isBuiltinType(type) || !isValidBuiltinType(text, type)) return [];
  return LIMITS.flatMap(([name, relation, holds]) => {
    const limit = facets[name];
    if (limit === undefined) return [];
    const order = compareValues(text, limit, primitiveOf(type));
    return order !== undefined && holds(order) ? [] : [{ relation, limit }];
  });
}
