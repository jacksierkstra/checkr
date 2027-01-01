import { ValidationError, ValidationErrorCode } from "@lib/types/validation.js";
import { Assessments, Value, isNamespaceDeclaration } from "@lib/validator/assessment.js";
import { DocumentValidator } from "@lib/validator/documentValidator.js";
import { Selected, selectNodes } from "@lib/validator/identityPath.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { valueKey } from "@lib/validator/valueKey.js";
import { childrenOf, localNameOf } from "@lib/xsd/checks/definitions.js";
import { Schema } from "@lib/xsd/schema.js";
import { directChildElements, nameKey, namespaceOfPrefix } from "@lib/xsd/utils/nodes.js";

// Never part of a value: XML does not allow this character.
const SEPARATOR = "\u0000";

/** The fields of one node that a selector found: as the document has them, for messages, and to compare them by. */
interface Row {
  text: string;
  key: string;
}

/** A field that has no simple type cannot be compared. */
type FieldValue = Value | "complex" | undefined;

/** The keys of each xs:key and xs:unique that an element can see, by constraint name. */
type KeyValues = Map<string, Set<string>>;

/**
 * The values that children pass up. A child only selects nodes inside itself, so a value from two children belongs to
 * two nodes; it is ambiguous and left out (Structures 1.0, 3.11.5).
 */
const passedUp = (children: KeyValues[]): KeyValues => {
  const names = new Set(children.flatMap((keys) => [...keys.keys()]));
  return new Map(
    [...names].map((name) => {
      const seen = new Set<string>();
      const ambiguous = new Set<string>();
      for (const value of children.flatMap((keys) => [...(keys.get(name) ?? [])]))
        (seen.has(value) ? ambiguous : seen).add(value);
      ambiguous.forEach((value) => seen.delete(value));
      return [name, seen];
    }),
  );
};

const withDescendants = (node: Element | Attr): Node[] =>
  "ownerElement" in node ? [node] : [node, ...Array.from(node.getElementsByTagNameNS("*", "*"))];

/** Checks the identity constraints on each element (Structures 1.0, 3.11.4). */
class IdentityChecker {
  readonly errors: ValidationError[] = [];
  private assessments: Assessments;
  private located: LocatedNamespaces;
  /** What no selector or field selects. */
  private skipped: Set<Node>;

  constructor(
    private schema: Schema,
    { assessments, located, skipped }: DocumentValidator,
  ) {
    this.assessments = assessments;
    this.located = located;
    this.skipped = new Set(schema.ignoresSkipped ? skipped.flatMap(withDescendants) : []);
  }

  /** Checks an element after its descendants, whose keys its own keyrefs can see. */
  check(node: Element): KeyValues {
    const assessment = this.assessments.get(node);
    if (!assessment) return new Map();
    const keys = passedUp(directChildElements(node).map((child) => this.check(child)));
    const constraints = assessment.declaration?.constraints ?? [];
    for (const constraint of constraints.filter(({ localName }) => localName !== "keyref")) {
      const name = localNameOf(constraint);
      // The element's own values win over ambiguous ones from below
      keys.set(name, new Set([...(keys.get(name) ?? []), ...this.checkKey(constraint, node)]));
    }
    for (const constraint of constraints.filter(({ localName }) => localName === "keyref"))
      this.checkKeyref(constraint, node, keys);
    return keys;
  }

  /** Checks an xs:key or xs:unique, and gives the values it found. */
  private checkKey(constraint: Element, scope: Element): Set<string> {
    const found = new Set<string>();
    for (const row of this.rowsOf(constraint, scope)) {
      if (!row) {
        if (constraint.localName === "key")
          this.report("MISSING_REQUIRED_ELEMENT", constraint, "is missing a required field", {
            element: scope.localName,
          });
      } else if (found.has(row.key)) {
        this.report("UNIQUENESS_VIOLATION", constraint, "has duplicate values", {
          element: scope.localName,
          expected: "unique field values",
          actual: row.text,
        });
      } else found.add(row.key);
    }
    return found;
  }

  private checkKeyref(constraint: Element, scope: Element, keys: KeyValues): void {
    const { name, isDeclared, isLoaded } = this.schema.keyOf(constraint);
    if (!isLoaded) return;
    const values = isDeclared ? keys.get(name) : undefined;
    for (const row of this.rowsOf(constraint, scope)) {
      // An incomplete keyref refers to nothing, so there is nothing to check.
      if (!row || values?.has(row.key)) continue;
      const reason = `references the missing value '${row.text}'`;
      this.report("REFERENCE_VIOLATION", constraint, reason, {
        element: scope.localName,
        expected: name,
        actual: row.text,
      });
    }
  }

  private report(
    code: ValidationErrorCode,
    constraint: Element,
    reason: string,
    more: Partial<ValidationError> & { element: string },
  ): void {
    const name = localNameOf(constraint);
    const message = `Identity constraint '${name}' ${reason} inside <${more.element}>.`;
    this.errors.push({ code, message, ...more });
  }

  /** The fields of each node that the selector finds; undefined for a node without one of them. */
  private rowsOf(constraint: Element, scope: Element): (Row | undefined)[] {
    const [selector, ...fields] = childrenOf(constraint);
    return this.select(scope, selector).flatMap(({ node, attribute }) => {
      if (attribute !== undefined) return [];
      const found = fields.map((field) => this.select(node, field));
      const values = found.map(([first]) => first && this.valueOf(first));
      if (found.some((nodes) => nodes.length > 1) || values.includes("complex")) {
        const reason = "has a field that selects several nodes, or one without a simple type,";
        this.report("TYPE_MISMATCH", constraint, reason, { element: scope.localName });
        return [];
      }
      const row = values.filter((value) => typeof value === "object");
      if (row.length < fields.length) return [undefined];
      return [
        {
          text: row.map(({ raw }) => raw.trim()).join(", "),
          key: row.map(valueKey).join(SEPARATOR),
        },
      ];
    });
  }

  private select(start: Element, path: Element): Selected[] {
    const found = selectNodes(start, path.getAttribute("xpath") ?? "", {
      defaultNamespace: this.schema.xpathNamespaceOf(path),
      namespaceOf: (prefix) => namespaceOfPrefix(prefix, path),
      attributesOf: (node) =>
        new Set([
          ...Array.from(node.attributes)
            .filter((attr) => !isNamespaceDeclaration(attr) && !this.skipped.has(attr))
            .map(nameKey),
          ...(this.assessments.get(node)?.attributes.keys() ?? []),
        ]),
    });
    return found.filter(({ node }) => !this.skipped.has(node));
  }

  /** A value of which the declaration may be in a schema that is not loaded is compared as text. */
  private untyped(at: Element, namespace: string | null, raw: string | null): FieldValue {
    return this.located.isKnown(namespace) ? "complex" : { raw: raw ?? "", at };
  }

  /** What a wildcard accepts without a declaration has no simple type. */
  private valueOf({ node, attribute }: Selected): FieldValue {
    const assessment = this.assessments.get(node);
    if (attribute !== undefined) {
      const [namespace, localName] = attribute.split(" ");
      const value = assessment?.attributes.get(attribute);
      return (
        value ?? this.untyped(node, namespace, node.getAttributeNS(namespace || null, localName))
      );
    }
    if (!assessment) return this.untyped(node, node.namespaceURI, node.textContent);
    return assessment.definition.content === "simple" ? assessment.value : "complex";
  }
}

export const identityErrors = (
  root: Element,
  schema: Schema,
  validated: DocumentValidator,
): ValidationError[] => {
  const checker = new IdentityChecker(schema, validated);
  checker.check(root);
  return checker.errors;
};
