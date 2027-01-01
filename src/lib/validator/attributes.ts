import { ValidationError } from "@lib/types/validation.js";
import { unboundNames } from "@lib/validator/assertedNodes.js";
import { Value, isNamespaceDeclaration } from "@lib/validator/assessment.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { ValueFault, Written, faultsOf, isSame, normalizeFor } from "@lib/xsd/checks/simpleType.js";
import { AttributeDeclaration, Schema, TypeDefinition } from "@lib/xsd/schema.js";
import { AttributeWildcard, allowsAttribute } from "@lib/xsd/utils/attributeWildcard.js";
import { nameKey } from "@lib/xsd/utils/nodes.js";
import { XSI_NAMESPACE } from "@lib/xsd/utils/builtinNames.js";

/** An enumeration in an attribute has another code than in an element: callers can depend on it. */
const CODES: Record<ValueFault["kind"], ValidationError["code"]> = {
  type: "ATTRIBUTE_INVALID",
  enumeration: "PATTERN_MISMATCH",
  pattern: "PATTERN_MISMATCH",
  range: "RANGE_VIOLATION",
  assertion: "ASSERTION_FAILED",
};

/** Validates the attributes of one element, and collects their values. */
export class AttributeValidator {
  readonly errors: ValidationError[] = [];
  readonly values = new Map<string, Value>();
  /** Those that an xs:alternative of an element inside this one sees. */
  readonly inheritable = new Map<string, Value>();

  /** Those that the xs:anyAttribute does not check. */
  readonly skipped: Attr[] = [];

  constructor(
    private node: Element,
    private schema: Schema,
    private located: LocatedNamespaces,
  ) {}

  validate({ attributes }: TypeDefinition): this {
    const { uses, isKnown } = attributes;
    const all = Array.from(this.node.attributes).filter((attr) => !isNamespaceDeclaration(attr));
    const present = all.filter(({ namespaceURI }) => namespaceURI !== XSI_NAMESPACE);
    // A type can require an xsi: attribute, but says nothing about its value (Structures 1.1, 3.4.4.2)
    const names = new Set((this.schema.hasXsiAttributes ? all : present).map(nameKey));
    for (const [key, use] of uses) if (!names.has(key)) this.addAbsent(key, use);

    const byWildcard = present.filter((attr) => {
      const use = uses.get(nameKey(attr));
      if (use) this.check(attr, use);
      return !use;
    });
    if (isKnown) this.checkUndeclared(byWildcard, attributes.wildcard);
    return this;
  }

  private report(attr: string, reason: string, more: Partial<ValidationError> = {}): void {
    const element = this.node.localName;
    this.errors.push({
      code: "ATTRIBUTE_INVALID",
      message: `Attribute '${attr}' in element <${element}> ${reason}.`,
      element,
      ...more,
    });
  }

  private addAbsent(key: string, use: AttributeDeclaration): void {
    if (use.isRequired) {
      this.report(use.name, "is required but missing", { code: "ATTRIBUTE_MISSING" });
      return;
    }
    const value = use.fixed ?? use.default;
    if (value) this.collect(key, value, use);
  }

  private collect(key: string, written: Written, declaration: AttributeDeclaration): void {
    const value = { ...written, type: declaration.simpleType };
    this.values.set(key, value);
    if (declaration.isInheritable) this.inheritable.set(key, value);
  }

  /** Checks an attribute against its declaration. */
  private check(attr: Attr, declaration: AttributeDeclaration): void {
    const { fixed, simpleType: type } = declaration;
    const value = { raw: attr.value, at: this.node };
    this.collect(nameKey(attr), value, declaration);
    const faults = type ? faultsOf(type, value) : [];
    faults.push(...unboundNames({ ...value, type }));
    for (const { kind, reason, expected, actual } of faults)
      this.report(attr.localName, reason, { code: CODES[kind], expected, actual });

    if (fixed === undefined || isSame(type, fixed, value)) return;
    const actual = type ? normalizeFor(value, type) : attr.value;
    this.report(attr.localName, `must be fixed to '${fixed.raw}', but found '${actual}'`, {
      expected: fixed.raw,
      actual,
    });
  }

  private checkUndeclared(attrs: Attr[], wildcard: AttributeWildcard): void {
    const { allowAnyAttribute, anyAttributeProcessContents = "strict" } = wildcard;
    for (const attr of attrs) {
      const { localName, namespaceURI } = attr;
      if (!allowAnyAttribute) this.report(localName, "is not declared in the schema");
      else if (!allowsAttribute(wildcard, namespaceURI ?? "", localName))
        this.report(localName, "is not declared, and no xs:anyAttribute accepts it", {
          expected: wildcard.constraint?.namespaces,
          actual: namespaceURI ?? "",
        });
      else if (anyAttributeProcessContents === "skip") this.skipped.push(attr);
      else this.checkGlobal(attr, anyAttributeProcessContents === "strict");
    }
  }

  private checkGlobal(attr: Attr, isStrict: boolean): void {
    const { localName, namespaceURI } = attr;
    const global = this.schema.globalAttribute(attr);
    if (global) this.check(attr, global);
    else if (isStrict && this.located.isKnown(namespaceURI))
      this.report(localName, 'must be declared in the schema (processContents="strict")');
    if (this.countSingleIds() > 1) this.report(localName, "is a second xs:ID in one element");
  }

  /** Counts each xs:ID of which an element can only have one. In 1.1 there can be more. */
  private countSingleIds(): number {
    return [...this.values.values()].filter(
      ({ type }) => type?.builtin === "xs:ID" && type.xsdVersion === "1.0",
    ).length;
  }
}
