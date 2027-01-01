import { ValidationError } from "@lib/types/validation.js";
import { Assessments, Value } from "@lib/validator/assessment.js";
import { SimpleType, itemsOf, memberOf, normalizeFor } from "@lib/xsd/checks/simpleType.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";

interface Identifiers {
  /** What has each xs:ID: in 1.1 the elements that it belongs to, in 1.0 something else each time that it is there. */
  ids: Map<string, Set<object>>;
  refs: string[];
  /** In 1.1 each xs:ID that is the value of the root: it would belong to the parent. */
  unowned: string[];
}

const addId = (id: string, owner: Node | null, { xsdVersion }: SimpleType, found: Identifiers) => {
  if (xsdVersion === "1.1" && owner?.nodeType !== 1) {
    found.unowned.push(id);
    return;
  }
  const owners = found.ids.get(id) ?? new Set();
  found.ids.set(id, owners.add(xsdVersion === "1.1" && owner ? owner : {}));
};

/** Collects the identifiers in a value. An xs:ID in it belongs to `owner`. */
const collect = (value: Value, owner: Node | null, found: Identifiers): void => {
  const { type } = value;
  if (!type) return;
  if (type.variety === "union") {
    collect({ ...value, type: memberOf(type, value) }, owner, found);
    return;
  }
  const text = normalizeFor(value, type);
  if (type.variety === "list") {
    itemsOf(text).forEach((item) =>
      collect({ ...value, type: type.parts[0], raw: item }, owner, found),
    );
  } else if (isValidBuiltinType(text, type.builtin)) {
    if (type.builtin === "xs:ID") addId(text, owner, type, found);
    if (type.builtin === "xs:IDREF") found.refs.push(text);
  }
};

/**
 * Reports each xs:ID that is there more than once, and each xs:IDREF without one (Structures 1.0, 3.3.4). In 1.1 an xs:ID
 * may be there more than once for one element, and must belong to one (Structures 1.1, 3.3.4.5 and 3.17.5.2).
 */
export const identifierErrors = (assessments: Assessments): ValidationError[] => {
  const found: Identifiers = { ids: new Map(), refs: [], unowned: [] };
  for (const [node, { value, attributes }] of assessments) {
    if (value) collect(value, node.parentNode, found);
    for (const attribute of attributes.values()) collect(attribute, node, found);
  }
  const duplicates = [...found.ids]
    .filter(([, { size }]) => size > 1)
    .map(
      ([id, { size }]): ValidationError => ({
        code: "DUPLICATE_ID",
        message: `ID value "${id}" is not unique in the document.`,
        expected: 1,
        actual: size,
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
  const unowned = found.unowned.map(
    (id): ValidationError => ({
      code: "UNRESOLVED_IDREF",
      message: `ID value "${id}" belongs to no element, because it is the value of the root.`,
      expected: "an element that the xs:ID belongs to",
      actual: id,
    }),
  );
  return [...duplicates, ...unresolved, ...unowned];
};
