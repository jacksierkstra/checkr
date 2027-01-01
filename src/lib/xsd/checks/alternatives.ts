import { Assertion, Assertions } from "@lib/xsd/checks/assertions.js";
import { Definitions, Type } from "@lib/xsd/checks/definitions.js";
import { directXsdChildren } from "@lib/xsd/utils/nodes.js";

/** A type that an element can get by its attributes. */
export interface Alternative {
  /** Undefined for the default: that applies when no test before it holds. */
  test?: Assertion;
  type: Type;
  /** The derivations that an xsi:type may not use, by the element or this type. */
  block: string[];
}

const sameTest = (own?: Assertion, other?: Assertion): boolean =>
  JSON.stringify(own?.expression) === JSON.stringify(other?.expression);

/** The xs:alternative elements of a schema. */
export class Alternatives {
  constructor(
    private definitions: Definitions,
    private assertions: Assertions,
  ) {}

  /** Those of an xs:element, or of the one that it refers to. When there are any, the last one is the default. */
  of(node: Element): Alternative[] {
    const element = this.definitions.find("element", node) ?? node;
    const written = directXsdChildren(element, "alternative");
    if (written.length === 0) return [];
    const isComplete = !written[written.length - 1].hasAttribute("test");
    return [...written, ...(isComplete ? [] : [element])].map((holder) => {
      const type = this.definitions.typeOf(holder);
      const test = this.assertions.testOf(holder);
      return { test, type, block: this.definitions.blockedBy(element, type) };
    });
  }

  /** Whether two xs:elements choose the same types by the same tests (Structures 1.1, 3.12). What is not loaded counts as the same. */
  areSame(node: Element, otherNode: Element): boolean {
    const [own, others] = [node, otherNode].map((element) => this.of(element));
    return (
      own.length === others.length &&
      own.every(({ test, type }, i) => {
        const other = others[i];
        const isSameType = type === other.type || type === undefined || other.type === undefined;
        return isSameType && sameTest(test, other.test);
      })
    );
  }
}
