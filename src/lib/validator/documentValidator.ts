import { ValidationError, ValidationErrorCode } from "@lib/types/validation.js";
import { AssertedElement, unboundNames, validValuesOf } from "@lib/validator/assertedNodes.js";
import { Assessments, Value, xsiAttribute } from "@lib/validator/assessment.js";
import { AttributeValidator } from "@lib/validator/attributes.js";
import { contentErrors } from "@lib/validator/contentErrors.js";
import {
  Accepts,
  ContentMatch,
  elementsFirst,
  leavesOf,
  matchContent,
} from "@lib/validator/contentMatch.js";
import { matchPath } from "@lib/validator/contentPath.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { actualType, nameOf } from "@lib/validator/xsiType.js";
import { assertionFault } from "@lib/xsd/checks/assertions.js";
import { Type } from "@lib/xsd/checks/definitions.js";
import { ContentModel, Particle, processContentsOf } from "@lib/xsd/checks/particles.js";
import { ValueFault, faultsOf, isSame } from "@lib/xsd/checks/simpleType.js";
import { ElementDeclaration, Schema, TypeDefinition } from "@lib/xsd/schema.js";
import { directChildElements } from "@lib/xsd/utils/nodes.js";

const CODES: Record<ValueFault["kind"], ValidationErrorCode> = {
  type: "TYPE_MISMATCH",
  enumeration: "TYPE_MISMATCH",
  pattern: "PATTERN_MISMATCH",
  range: "RANGE_VIOLATION",
  assertion: "ASSERTION_FAILED",
};

/** The text and CDATA in an element itself. */
const ownText = (node: Element): string =>
  Array.from(node.childNodes)
    .filter(({ nodeType }) => nodeType === 3 || nodeType === 4)
    .map(({ nodeValue }) => nodeValue ?? "")
    .join("");

/** Validates each element of a document against the declaration that it matches, in one walk. */
export class DocumentValidator {
  readonly errors: ValidationError[] = [];
  readonly assessments: Assessments = new Map();

  /** What wildcards do not check: attributes, and elements of which all that is in them is not checked either. */
  readonly skipped: (Element | Attr)[] = [];

  readonly located: LocatedNamespaces;
  /** The inheritable attributes of the elements around the one that is validated, by namespace and name. */
  private inherited = new Map<string, Value>();

  constructor(
    private schema: Schema,
    private root: Element,
  ) {
    this.located = new LocatedNamespaces(schema, root);
  }

  validate(): void {
    const { root } = this;
    const declaration = this.schema.globalElement(root);
    // An xsi:type says enough to validate an element without a declaration
    if (declaration || xsiAttribute(root, "type") !== undefined)
      this.validateElement(root, declaration);
    else this.report(root, "UNEXPECTED_ELEMENT", "is not declared in the schema");
  }

  private report(
    node: Element,
    code: ValidationErrorCode,
    reason: string,
    more: Partial<ValidationError> = {},
  ): void {
    const element = node.localName;
    this.errors.push({ code, message: `Element <${element}> ${reason}.`, element, ...more });
  }

  /**
   * Without a declaration the element has type xs:anyType, unless its xsi:type says otherwise. `localType` is what the
   * content around an element that a wildcard accepts declares for its name.
   */
  private validateElement(node: Element, declaration?: ElementDeclaration, localType?: Type): void {
    if (declaration?.isAbstract)
      this.report(node, "ABSTRACT_ELEMENT", "is abstract: only a member of its group can be used");
    const { type, error } = actualType(node, declaration, {
      schema: this.schema,
      located: this.located,
      inherited: this.inherited,
      localType,
    });
    if (error) {
      this.errors.push(error);
      return;
    }
    if (type === undefined) return; // Not loaded (ADR-009)
    if (!this.schema.isSubstitutable(type, localType))
      this.report(node, "TYPE_MISMATCH", "has another type than the content around it declares", {
        expected: nameOf(localType),
        actual: nameOf(type),
      });
    if (type === "xs:error") {
      this.report(node, "TYPE_MISMATCH", "is not allowed: its type is xs:error", {
        expected: type,
      });
      return;
    }
    const definition = this.schema.definitionOf(type);
    if (definition.isAbstract)
      this.report(node, "ABSTRACT_ELEMENT", "has an abstract type, so it needs an xsi:type");

    const attributes = new AttributeValidator(node, this.schema, this.located).validate(definition);
    this.errors.push(...attributes.errors);
    this.skipped.push(...attributes.skipped);
    const isNil = this.checkNil(node, declaration);
    const outer = this.inherited;
    if (attributes.inheritable.size > 0)
      this.inherited = new Map([...outer, ...attributes.inheritable]);
    const value = isNil ? undefined : this.validateContent(node, declaration, definition);
    this.inherited = outer;
    const { values } = attributes;
    this.assessments.set(node, { declaration, definition, isNil, value, attributes: values });
    if (definition.assertions.length > 0) this.checkAssertions(node, definition, value);
  }

  /** Structures 1.1, 3.13.4. What is in the element was validated before. */
  private checkAssertions(node: Element, { assertions }: TypeDefinition, value?: Value): void {
    const item = new AssertedElement(node, this.assessments);
    const values = (value && validValuesOf(value, node)) ?? [];
    for (const assertion of assertions) {
      const fault = assertionFault(assertion, values, item);
      if (fault) this.report(node, "ASSERTION_FAILED", fault, { expected: assertion.test });
    }
  }

  /** Whether the element is nil: then its type and its default do not apply. */
  private checkNil(node: Element, declaration?: ElementDeclaration): boolean {
    const nil = xsiAttribute(node, "nil");
    if (nil === undefined) return false;
    if (declaration && !declaration.isNillable) {
      this.report(node, "NIL_NOT_ALLOWED", "has an xsi:nil, but is not declared nillable");
      return true;
    }
    if (nil !== "true" && nil !== "1") return false;
    if (node.textContent || directChildElements(node).length > 0)
      this.report(node, "TYPE_MISMATCH", 'has xsi:nil="true", but is not empty');
    if (declaration?.fixed !== undefined)
      this.report(node, "TYPE_MISMATCH", "is nil, but must have a fixed value");
    return true;
  }

  /** Validates what an element holds, and gives its value when that is a simple one. */
  private validateContent(
    node: Element,
    declaration: ElementDeclaration | undefined,
    definition: TypeDefinition,
  ): Value | undefined {
    const { content, simpleType } = definition;
    const children = directChildElements(node);
    const text = ownText(node);
    const isEmpty = children.length === 0 && text === "";
    const raw = isEmpty ? (declaration?.default ?? declaration?.fixed ?? "") : text;

    if (content === "simple") {
      for (const child of children)
        this.report(child, "UNEXPECTED_ELEMENT", `is not allowed: <${node.localName}> has a value`);
      this.validateValue(node, raw, declaration, definition);
      const value = { raw, type: simpleType };
      // The prefixes in a default are those of the schema
      if (!isEmpty) this.reportFaults(node, unboundNames(value, node));
      return value;
    }
    if (definition.type === "xs:anyType") this.validateLax(children);
    else this.validateChildren(node, children, definition);

    if (content === "mixed") this.checkFixedText(node, raw, declaration, children);
    else if (
      content &&
      (/[^ \t\n\r]/.test(text) || (content === "empty" && !isEmpty && !children.length))
    )
      this.report(node, "TYPE_MISMATCH", "contains text, which its type does not allow", {
        expected: content === "empty" ? "no content" : "only elements",
        actual: text,
      });
    return undefined;
  }

  private reportFaults(node: Element, faults: ValueFault[]): void {
    for (const { kind, reason, expected, actual } of faults)
      this.report(node, CODES[kind], reason, { expected, actual });
  }

  private validateValue(
    node: Element,
    raw: string,
    declaration: ElementDeclaration | undefined,
    { simpleType }: TypeDefinition,
  ): void {
    this.reportFaults(node, simpleType ? faultsOf(simpleType, raw) : []);
    const fixed = declaration?.fixed;
    if (fixed !== undefined && !isSame(simpleType, fixed, raw)) this.reportFixed(node, fixed, raw);
  }

  /** Mixed content with a fixed value is compared as text, and holds no elements (Structures 1.0, 3.3.4). */
  private checkFixedText(
    node: Element,
    raw: string,
    declaration: ElementDeclaration | undefined,
    children: Element[],
  ): void {
    const fixed = declaration?.fixed;
    if (fixed !== undefined && (children.length > 0 || raw !== fixed))
      this.reportFixed(node, fixed, raw);
  }

  private reportFixed(node: Element, fixed: string, actual: string): void {
    this.report(node, "TYPE_MISMATCH", `must have the fixed value "${fixed}"`, {
      expected: fixed,
      actual,
    });
  }

  private validateChildren(
    node: Element,
    children: Element[],
    { type, content, model }: TypeDefinition,
  ): void {
    if (!model) {
      if (content)
        for (const child of children)
          this.report(child, "UNEXPECTED_ELEMENT", `is not declared for <${node.localName}>`);
      return;
    }
    const accepts = this.schema.acceptsIn(model, children);
    const { isValid, particles } = this.match(model, children.length, accepts);
    const leaves = isValid ? [] : elementsFirst(leavesOf(model));
    if (!isValid && model.open) leaves.push(model.open.wildcard);
    if (!isValid && content) this.reportContent(node, children, model);
    children.forEach((child, i) => {
      // Behind a mistake the name decides
      const particle = particles[i] ?? leaves.find((leaf) => accepts(leaf, i));
      if (particle?.kind === "any")
        this.validateByWildcard(child, processContentsOf(particle.node), type);
      else if (particle) this.validateMatched(child, particle);
    });
  }

  private hasPrecedence(model: Particle): boolean {
    return this.schema.elementsWin && leavesOf(model).some(({ kind }) => kind === "any");
  }

  private match(model: ContentModel, count: number, accepts: Accepts): ContentMatch {
    const needsPath =
      model.kind !== "all" && (model.open !== undefined || this.hasPrecedence(model));
    return (needsPath ? matchPath : matchContent)(model, count, accepts);
  }

  private reportContent(node: Element, children: Element[], model: ContentModel): void {
    const leaves = leavesOf(model);
    const accepts = this.schema.acceptsIn(model, children);
    const isBlocked: Accepts = (leaf, i) => this.schema.isBlocked(leaf, children[i]);
    const { open } = model;
    const known: number[] = [];
    /** What only the open content accepts. */
    const extra: number[] = [];
    children.forEach((child, i) => {
      if (leaves.some((leaf) => accepts(leaf, i))) {
        known.push(i);
      } else if (open && accepts(open.wildcard, i)) {
        extra.push(i);
      } else if (leaves.some((leaf) => isBlocked(leaf, i))) {
        known.push(i);
        this.report(child, "DERIVATION_BLOCKED", "is blocked from substituting its head");
      } else {
        this.report(child, "UNEXPECTED_ELEMENT", `is not declared for <${node.localName}>`);
      }
    });
    const lastKnown = known.at(-1) ?? 0;
    for (const i of open?.mode === "suffix" ? extra : [])
      if (i < lastKnown)
        this.report(
          children[i],
          "SEQUENCE_VIOLATION",
          `can only be after the elements that are declared for <${node.localName}>`,
        );
    // The rest can have mistakes of its own
    const acceptsKnown: Accepts = (leaf, i) => accepts(leaf, known[i]) || isBlocked(leaf, known[i]);
    const { isValid, particles } = this.match(model, known.length, acceptsKnown);
    if (isValid) return;
    const left = [...known.keys()].filter((k) => !open || particles[k] !== open.wildcard);
    const rest = left.map((k) => children[known[k]]);
    const acceptsLeft: Accepts = (leaf, i) => acceptsKnown(leaf, left[i]);
    const errors = contentErrors(model, rest, acceptsLeft, node.localName);
    // An xs:any that misses a child which an xs:element took looks like a wrong order
    const acceptsTaken: Accepts = (leaf, i) =>
      acceptsLeft(leaf, i) && (particles[left[i]] ?? leaf).kind === leaf.kind;
    this.errors.push(
      ...(errors[0].code === "SEQUENCE_VIOLATION" && this.hasPrecedence(model)
        ? contentErrors(model, rest, acceptsTaken, node.localName)
        : errors),
    );
  }

  private validateMatched(child: Element, particle: Particle): void {
    const declaration = this.schema.matchedBy(particle, child);
    if (declaration) this.validateElement(child, declaration);
  }

  private validateLax(children: Element[]): void {
    for (const child of children) this.validateElement(child, this.schema.globalElement(child));
  }

  private validateByWildcard(child: Element, processContents: string, parent: Type): void {
    if (processContents === "skip") {
      this.skipped.push(child);
      return;
    }
    const declaration = this.schema.globalElement(child);
    const localType = this.schema.localTypeOf(parent, child);
    const isUnknown =
      !declaration && localType === undefined && xsiAttribute(child, "type") === undefined;
    if (isUnknown && processContents === "strict") {
      if (this.located.isKnown(child.namespaceURI))
        this.report(
          child,
          "UNEXPECTED_ELEMENT",
          'must be declared in the schema (processContents="strict")',
        );
      return;
    }
    this.validateElement(child, declaration, localType);
  }
}
