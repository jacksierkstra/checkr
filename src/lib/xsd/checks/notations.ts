import { ValidationError } from "@lib/types/validation.js";
import { Definitions, childrenOf } from "@lib/xsd/checks/definitions.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { placeOf } from "@lib/xsd/utils/locations.js";
import { namespaceOfReference } from "@lib/xsd/utils/nodes.js";
import { isMissing } from "@lib/xsd/utils/notLoaded.js";

const NOTATION = "xs:NOTATION";

/**
 * The attribute with which each element uses a type. A union is not here: the W3C suite calls a schema valid that has
 * xs:NOTATION as a member type (`particlesZ007`).
 */
const TYPE_USES = new Map([
  ["element", "type"],
  ["alternative", "type"],
  ["attribute", "type"],
  ["list", "itemType"],
  ["extension", "base"],
]);

/** Reports each use of xs:NOTATION without an enumeration, and each value in one that is no notation (Datatypes 1.0, 3.2.19). */
export const checkNotations = (
  definitions: Definitions,
  simpleTypes: SimpleTypes,
): ValidationError[] => {
  const checkUse = (node: Element, attribute: string): ValidationError[] =>
    definitions
      .typesIn(node, attribute)
      // Simple content is reported on its xs:extension
      .filter((type) => typeof type === "string" || type?.localName === "simpleType")
      .map((type) => simpleTypes.typeOf(type))
      .filter((type) => type?.primitive === NOTATION && !type.enumeration)
      .map(() => invalid(`The ${NOTATION} of ${tagOf(node)} needs an enumeration.`, NOTATION));

  const isUnknown = (enumeration: Element): boolean => {
    const [, prefix = ""] = (enumeration.getAttribute("value") ?? "").trim().split(":").reverse();
    const namespace = namespaceOfReference(prefix, enumeration);
    if (prefix && !namespace) return true;
    const isDeclared = definitions.find("notation", enumeration, "value") !== undefined;
    return isMissing(definitions.documents, enumeration, namespace, isDeclared);
  };

  const checkValues = (restriction: Element): ValidationError[] =>
    simpleTypes.typeIn(restriction)?.primitive === NOTATION
      ? childrenOf(restriction)
          .filter((facet) => facet.localName === "enumeration" && isUnknown(facet))
          .map((facet) => facet.getAttribute("value") ?? "")
          .map((value) =>
            invalid(
              `The schema${placeOf(restriction)} does not declare the notation "${value}".`,
              value,
            ),
          )
      : [];

  return definitions.nodes.flatMap((node) => {
    if (node.localName === "restriction") return checkValues(node);
    const attribute = TYPE_USES.get(node.localName);
    return attribute ? checkUse(node, attribute) : [];
  });
};
