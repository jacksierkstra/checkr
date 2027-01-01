import { ValidationError } from "@lib/types/validation.js";
import { contentOf } from "@lib/xsd/checks/content.js";
import { Definitions, tokensOf } from "@lib/xsd/checks/definitions.js";
import { isSimple } from "@lib/xsd/checks/derivation.js";
import { SimpleTypes } from "@lib/xsd/checks/facets.js";
import { accepts } from "@lib/xsd/checks/simpleType.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { XSI_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";
import { targetNamespaceOf } from "@lib/xsd/utils/nodes.js";

/** Reports a `targetNamespace` other than that of the schema outside a restriction (Structures 1.1, 3.2.3 and 3.3.3). */
const checkTarget = (node: Element, definitions: Definitions): ValidationError[] => {
  const namespace = targetNamespaceOf(node);
  if (
    !node.hasAttribute("targetNamespace") ||
    (namespace && namespace === definitions.targetNamespaceAt(node))
  )
    return [];
  let holder = node.parentNode as Element;
  while (!/^(restriction|complexType|schema)$/.test(holder.localName))
    holder = holder.parentNode as Element;
  return holder.localName === "restriction" && tokensOf(holder, "base")[0] !== "xs:anyType"
    ? []
    : [
        invalid(
          `The targetNamespace of ${tagOf(node)} is not that of the schema, which only a restriction allows.`,
          namespace,
        ),
      ];
};

/** Reports an attribute whose type is not simple, or that is declared in the namespace of `xsi:type`. */
const checkAttribute = (node: Element, definitions: Definitions): ValidationError[] => {
  const name = node.getAttribute("name");
  if (!name) return [];
  if (definitions.namespaceOf(node) === XSI_NAMESPACE)
    return [invalid(`${tagOf(node)} cannot be declared in ${XSI_NAMESPACE}.`, name)];
  return isSimple(definitions.typeOf(node))
    ? []
    : [invalid(`The type of ${tagOf(node)} is not simple.`, node.getAttribute("type") ?? "")];
};

/** Reports a `default` or `fixed` that its type does not accept (Structures 1.0, 3.2.6 and 3.3.6). */
const checkValue = (
  node: Element,
  definitions: Definitions,
  simpleTypes: SimpleTypes,
): ValidationError[] => {
  const constraint = ["default", "fixed"].find((name) => node.hasAttribute(name));
  if (!constraint) return [];
  const value = node.getAttribute(constraint) ?? "";
  const report = (reason: string) => [
    invalid(`The ${constraint} "${value}" of ${tagOf(node)} ${reason}.`, value),
  ];
  const type = definitions.typeOf(node);
  const content = contentOf(type, definitions);
  if (content && content.kind !== "simple")
    return content.kind === "mixed" && content.isEmptiable
      ? []
      : report("needs a type with simple content, or with mixed content that can be empty");

  const simpleType = simpleTypes.typeOf(type);
  if (simpleType?.builtin === "xs:ID" && simpleType.xsdVersion === "1.0")
    return report("is not allowed on an xs:ID");
  return !simpleType || accepts(simpleType, { raw: value, at: node })
    ? []
    : report("is not a value of its type");
};

/** Reports each declaration whose type or value is not allowed. */
export const checkDeclarations = (
  definitions: Definitions,
  simpleTypes: SimpleTypes,
): ValidationError[] =>
  definitions.nodes
    .filter(({ localName }) => localName === "element" || localName === "attribute")
    .flatMap((node) => {
      const errors = checkTarget(node, definitions);
      if (node.localName === "attribute") errors.push(...checkAttribute(node, definitions));
      return errors.length > 0 ? errors : checkValue(node, definitions, simpleTypes);
    });
