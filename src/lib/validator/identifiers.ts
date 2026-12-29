import { ValidationError } from "@lib/types/validation.js";
import { Assessments, Value } from "@lib/validator/assessment.js";
import { SimpleType, itemsOf, memberOf, normalizeFor } from "@lib/xsd/checks/simpleType.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";

interface Identifiers {
  /** How often each xs:ID is there. */
  ids: Map<string, number>;
  refs: string[];
}

const collect = (type: SimpleType | undefined, raw: string, found: Identifiers): void => {
  if (!type) return;
  if (type.variety === "union") {
    collect(memberOf(type, raw), raw, found);
    return;
  }
  const text = normalizeFor(raw, type);
  if (type.variety === "list") {
    itemsOf(text).forEach((item) => collect(type.parts[0], item, found));
  } else if (isValidBuiltinType(text, type.builtin)) {
    if (type.builtin === "xs:ID") found.ids.set(text, (found.ids.get(text) ?? 0) + 1);
    if (type.builtin === "xs:IDREF") found.refs.push(text);
  }
};

/** Reports each xs:ID that is there more than once, and each xs:IDREF without one (Structures 1.0, 3.3.4). */
export const identifierErrors = (assessments: Assessments): ValidationError[] => {
  const found: Identifiers = { ids: new Map(), refs: [] };
  for (const { value, attributes } of assessments.values()) {
    const values: (Value | undefined)[] = [value, ...attributes.values()];
    for (const one of values) if (one) collect(one.type, one.raw, found);
  }
  const duplicates = [...found.ids]
    .filter(([, count]) => count > 1)
    .map(
      ([id, count]): ValidationError => ({
        code: "DUPLICATE_ID",
        message: `ID value "${id}" appears ${count} times in the document.`,
        expected: 1,
        actual: count,
      }),
    );
  const unresolved = found.refs
    .filter((ref) => !found.ids.has(ref))
    .map(
      (ref): ValidationError => ({
        code: "UNRESOLVED_IDREF",
        message: `IDREF value "${ref}" does not match any ID in the document.`,
        expected: "existing xs:ID",
        actual: ref,
      }),
    );
  return [...duplicates, ...unresolved];
};
