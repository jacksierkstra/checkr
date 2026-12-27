# How to add support for a new XSD feature

This is the most common change to this codebase. Follow these steps in order:

**1. Add fields to the schema types** (`src/lib/types/xsd.ts`)  
Add any new properties to `XSDElement`, `XSDRestriction`, `XSDExtension`, or introduce a new interface if needed. This is the source of truth for what the library understands.

**2. Add an XSD parsing step** (`src/lib/xsd/pipeline/steps/`)  
Create a new class implementing `PipelineStep<Element, Partial<XSDElement>>`. The `execute` method receives a raw DOM `Element` and must return **only the fields it is responsible for** as a `Partial<XSDElement>`. Do not return a full object. Register a step that reads a `complexType` in `complexTypeSteps` (`src/lib/xsd/pipeline/steps/inlineType.ts`), which runs for global and nested elements. Add any other step to the list in the `XSDPipelineParserImpl` constructor; it runs only for top-level schema nodes.

**3. Add a validation step if needed** (`src/lib/validator/pipeline/steps/`)  
If the new feature requires runtime validation, create a function matching `NodeValidationStep = (node: Element, schema: XSDElement) => ValidationError[]` or `GlobalValidationStep = (nodes: Element[], schema: XSDElement) => ValidationError[]`. Register node-level steps in `ValidatorImpl`'s `nodePipeline`, occurrence-style steps in `globalPipeline`.

> **Document-level steps** (signature `(xmlDoc: XMLDocument, schema: XSDSchema) => ValidationError[]`) sit outside both pipelines and are called directly in `ValidatorImpl.validate()`. `validateRootElements`, `validateIdentityConstraints` and `validateIdSemantics` use this pattern. Introduce a new document-level function only if the check genuinely needs the full document root and the entire `XSDSchema` — most new validation rules belong in the node or global pipeline instead.

Each function must return `ValidationError[]` — never `string[]`, never `void`. Use a structured `code` from `ValidationErrorCode` and populate `element`, `expected`, and `actual` where applicable. Example:

```ts
import { NodeValidationStep, ValidationError } from "@lib/types/validation.js";

export const validateMyFeature: NodeValidationStep = (node, schema) => {
  const errors: ValidationError[] = [];
  // ...
  errors.push({
    code: "TYPE_MISMATCH",
    message: `Element <${schema.name}> must be X, but found "${node.textContent}".`,
    element: schema.name,
    expected: "X",
    actual: node.textContent,
  });
  return errors;
};
```

**4. Update the resolver if the feature involves type references**  
Use this rule to decide:
- If the feature is a **new form of type inheritance** (e.g., `xs:union`): add a new module + interface pair in `src/lib/xsd/resolvers/modules/`, following the pattern in `interfaces.ts`.
- If the feature **extends existing inheritance behaviour** (e.g., a new property on `xs:extension`): update the relevant existing module behind its existing interface.

**5. Write a co-located test file**  
Place `yourFeature.test.ts` next to `yourFeature.ts`. Use inline XML/XSD strings — no fixture files. Tests must be self-contained and avoid file I/O so the test suite runs identically in Node.js and browser environments.
