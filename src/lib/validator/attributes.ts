import { ValidationError } from "@lib/types/validation.js";
import {
  Value,
  XSI_NAMESPACE,
  isNamespaceDeclaration,
  nameKey,
} from "@lib/validator/assessment.js";
import { LocatedNamespaces } from "@lib/validator/locatedNamespaces.js";
import { localNameOf, tokensOf } from "@lib/xsd/checks/definitions.js";
import { fixedValueOf } from "@lib/xsd/checks/fixedValues.js";
import { ValueFault, faultsOf, isSame, normalizeFor } from "@lib/xsd/checks/simpleType.js";
import { Schema, TypeDefinition } from "@lib/xsd/schema.js";
import { AttributeWildcard, allowsAttribute } from "@lib/xsd/utils/attributeWildcard.js";

/** An enumeration in an attribute has another code than in an element: callers can depend on it. */
const CODES: Record<ValueFault["kind"], ValidationError["code"]> = {
  type: "ATTRIBUTE_INVALID",
  enumeration: "PATTERN_MISMATCH",
  pattern: "PATTERN_MISMATCH",
  range: "RANGE_VIOLATION",
};

/** Validates the attributes of one element, and collects their values. */
export class AttributeValidator {
  readonly errors: ValidationError[] = [];
  readonly values = new Map<string, Value>();

  constructor(
    private node: Element,
    private schema: Schema,
    private located: LocatedNamespaces,
  ) {}

  validate({ attributes }: TypeDefinition): this {
    const { uses, isKnown } = attributes;
    const present = Array.from(this.node.attributes).filter(
      (attr) => !isNamespaceDeclaration(attr) && attr.namespaceURI !== XSI_NAMESPACE,
    );
    const names = new Set(present.map(nameKey));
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

  private addAbsent(key: string, use: Element): void {
    if (tokensOf(use, "use")[0] === "required") {
      this.report(localNameOf(use), "is required but missing", { code: "ATTRIBUTE_MISSING" });
      return;
    }
    const { definitions, simpleTypes } = this.schema;
    const global = definitions.find("attribute", use);
    const raw =
      use.getAttribute("default") ??
      fixedValueOf(use, definitions) ??
      global?.getAttribute("default") ??
      undefined;
    if (raw !== undefined)
      this.values.set(key, { raw, type: simpleTypes.typeOf(definitions.typeOf(use)) });
  }

  /** Checks an attribute against its declaration. */
  private check(attr: Attr, declaration: Element): void {
    const { definitions, simpleTypes } = this.schema;
    const type = simpleTypes.typeOf(definitions.typeOf(declaration));
    this.values.set(nameKey(attr), { raw: attr.value, type });
    for (const { kind, reason, expected, actual } of type ? faultsOf(type, attr.value) : [])
      this.report(attr.localName, reason, { code: CODES[kind], expected, actual });

    const fixed = fixedValueOf(declaration, definitions);
    if (fixed === undefined || isSame(type, fixed, attr.value)) return;
    const actual = type ? normalizeFor(attr.value, type) : attr.value;
    this.report(attr.localName, `must be fixed to '${fixed}', but found '${actual}'`, {
      expected: fixed,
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
          expected: wildcard.anyAttributeNamespace,
          actual: namespaceURI ?? "",
        });
      else if (anyAttributeProcessContents !== "skip")
        this.checkGlobal(attr, anyAttributeProcessContents === "strict");
    }
  }

  private checkGlobal(attr: Attr, isStrict: boolean): void {
    const { localName, namespaceURI } = attr;
    const global = this.schema.definitions.global("attribute", namespaceURI ?? "", localName);
    if (global) this.check(attr, global);
    else if (isStrict && this.located.isKnown(namespaceURI))
      this.report(localName, 'must be declared in the schema (processContents="strict")');
    if (this.countIds() > 1) this.report(localName, "is a second xs:ID in one element");
  }

  private countIds(): number {
    return [...this.values.values()].filter(({ type }) => type?.builtin === "xs:ID").length;
  }
}
