import { SimpleType } from "@lib/xsd/checks/simpleType.js";
import { ElementDeclaration } from "@lib/xsd/schema.js";

/** The value of an element or attribute, with its default when it has none itself. */
export interface Value {
  raw: string;
  /** Undefined for a type that is not known, such as that of an undeclared attribute. */
  type?: SimpleType;
}

/** What validation found out about an element. Identity constraints and identifiers read it. */
interface Assessment {
  declaration?: ElementDeclaration;
  /** Whether its type gives it a value. */
  isSimple: boolean;
  /** Undefined for an element that is nil, or not simple. */
  value?: Value;
  /** By namespace and name, with absent attributes that have a default. */
  attributes: Map<string, Value>;
}

/** The elements that were validated. One that a wildcard skips is not there. */
export type Assessments = Map<Node, Assessment>;

/** The key by which a schema and a document have the same name. */
export const nameKey = (node: Element | Attr): string =>
  `${node.namespaceURI ?? ""} ${node.localName}`;

const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

export const isNamespaceDeclaration = ({ name, namespaceURI }: Attr): boolean =>
  namespaceURI === XMLNS_NAMESPACE || name === "xmlns" || name.startsWith("xmlns:");

export const XSI_NAMESPACE = "http://www.w3.org/2001/XMLSchema-instance";

/** An attribute that means the same in every document, whatever its prefix is. */
export const xsiAttribute = (node: Element, name: string): string | undefined =>
  node.getAttributeNodeNS(XSI_NAMESPACE, name)?.value.trim();
