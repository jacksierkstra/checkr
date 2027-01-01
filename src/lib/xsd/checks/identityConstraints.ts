import { ValidationError } from "@lib/types/validation.js";
import { Definitions, childrenOf } from "@lib/xsd/checks/definitions.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { isValidBuiltinType } from "@lib/xsd/utils/builtinTypeCheck.js";
import { DESCENDANTS, IDENTITY_STEP } from "@lib/xsd/utils/identityStep.js";

const isName = (name: string): boolean => isValidBuiltinType(name, "xs:NCName");

/** Why a step is not allowed; undefined when it is. */
const stepFault = (step: string, mayBeAttribute: boolean, node: Element): string | undefined => {
  if (step === ".") return undefined;
  const [, axis = "child", prefix, name] = IDENTITY_STEP.exec(step) ?? [];
  if (!name || (name !== "*" && !isName(name)) || (prefix && !isName(prefix)))
    return `has the step "${step}", which XSD does not allow`;
  if (!axis.startsWith("child") && !mayBeAttribute)
    return `has "${step}", but an attribute can only be the last step of a field`;
  // Bound without a declaration
  if (!prefix || prefix === "xml" || node.lookupNamespaceURI(prefix)) return undefined;
  return `has the prefix "${prefix}", which is not declared`;
};

/** Reports an `xpath` outside the subset of Structures 1.0, 3.11.6. */
const checkPath = (node: Element): ValidationError[] => {
  const xpath = node.getAttribute("xpath") ?? "";
  const fault = xpath
    .split("|")
    .flatMap((path) => {
      const steps = path.trim().replace(DESCENDANTS, "").split("/");
      return steps.map((step, i) =>
        stepFault(step.trim(), node.localName === "field" && i === steps.length - 1, node),
      );
    })
    .find(Boolean);
  return fault ? [invalid(`The xpath "${xpath}" of ${tagOf(node)} ${fault}.`, xpath)] : [];
};

const fieldCount = (constraint: Element): number =>
  childrenOf(constraint).filter(({ localName }) => localName === "field").length;

/** Reports a keyref with another number of fields than its key. */
const checkKeyref = (node: Element, definitions: Definitions): ValidationError[] => {
  const key = definitions.find("key", node, "refer");
  if (!key || fieldCount(key) === fieldCount(node)) return [];
  const name = node.getAttribute("name") ?? "";
  return [invalid(`${tagOf(node)} must have as many fields as ${tagOf(key)}.`, name)];
};

/** Reports each identity constraint that breaks a rule of Structures 1.0, 3.11.6. */
export const checkIdentityConstraints = (definitions: Definitions): ValidationError[] =>
  definitions.nodes.flatMap((node) => {
    if (node.localName === "selector" && definitions.root.hasAttribute("xpathDefaultNamespace"))
      return [
        invalid(
          `checkr does not support xpathDefaultNamespace for ${tagOf(node)} yet.`,
          "xpathDefaultNamespace",
        ),
      ];
    if (node.localName === "selector" || node.localName === "field") return checkPath(node);
    return node.localName === "keyref" ? checkKeyref(node, definitions) : [];
  });
