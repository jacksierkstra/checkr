import { ResolveSchema, SchemaRequest } from "@lib/types/resolveSchema.js";
import { ValidationError } from "@lib/types/validation.js";
import { XsdVersion } from "@lib/types/xsdVersion.js";
import { XMLParser } from "@lib/xml/parser.js";
import { childrenOf } from "@lib/xsd/checks/definitions.js";
import { schemaNodes } from "@lib/xsd/checks/names.js";
import { invalid, tagOf } from "@lib/xsd/checks/structure.js";
import { findOverrides } from "@lib/xsd/overrides.js";
import { findRedefinitions } from "@lib/xsd/redefinitions.js";
import { ResolverError, SchemaInvalidError, throwIfAny } from "@lib/xsd/schemaErrors.js";
import { removeExcludedNodes } from "@lib/xsd/utils/conditionalInclusion.js";
import { resolveLocation, setLocation } from "@lib/xsd/utils/locations.js";
import {
  adoptNamespace,
  directChildElements,
  directXsdChildren,
  targetNamespaceOf,
} from "@lib/xsd/utils/nodes.js";
import { INCLUSIONS, SchemaDocuments, unloadedNamespaces } from "@lib/xsd/utils/notLoaded.js";

/** An xs:schema and the location of its document. */
interface Loaded {
  root: Element;
  location?: string;
}

/** Structures 1.0, 4.2.3: Import Constraints and Semantics, clause 1. */
const checkImport = (node: Element, root: Element): ValidationError[] => {
  const namespace = targetNamespaceOf(root);
  if ((node.getAttribute("namespace")?.trim() ?? "") !== namespace) return [];
  const reason = node.hasAttribute("namespace")
    ? "has the target namespace of its own schema"
    : "needs a namespace, because its schema has no target namespace";
  return [invalid(`${tagOf(node)} ${reason}.`, namespace)];
};

const locationOf = (node: Element, base: string | undefined): string | undefined => {
  const hint = node.getAttribute("schemaLocation")?.trim();
  return hint === undefined ? undefined : resolveLocation(hint, base);
};

/** Reads the documents of one schema: the one that was passed, and those that each xs:import, xs:include, xs:redefine and xs:override asks for. */
class Loading {
  readonly documents: SchemaDocuments;
  readonly errors: ValidationError[] = [];
  /** By text, and by the namespace that it got from the schema that includes it. So a circle ends and a document with two locations counts once. */
  private loaded = new Map<string, Loaded>();
  private unloaded = new Set<string>();
  /** What each of the elements that ask for a schema gives. */
  private targets = new Map<Element, Element>();
  /** The namespaces of each xs:import without a location that gave nothing. */
  private unlocated = new Set<string>();

  constructor(
    main: Loaded,
    text: string,
    private read: (text: string, location: string) => Element,
    private ask: (request: SchemaRequest) => string | undefined,
  ) {
    this.loaded.set(text, main);
    // The map grows while this goes through it
    for (const document of this.loaded.values()) {
      for (const node of directXsdChildren(document.root, "import")) {
        const mistakes = checkImport(node, document.root);
        this.errors.push(...mistakes);
        if (mistakes.length === 0) this.import(node, document.location);
      }
      for (const name of INCLUSIONS)
        for (const node of directXsdChildren(document.root, name)) this.include(node, document);
    }
    this.documents = this.find();
  }

  private find(): SchemaDocuments {
    const roots = [...this.loaded.values()].map(({ root }) => root);
    const present = new Set(roots.map(targetNamespaceOf));
    // Without a location it can mean a document that another one imports
    const absent = [...this.unlocated].filter((namespace) => !present.has(namespace));
    const unloaded = new Set([...this.unloaded, ...absent]);
    const { targets } = this;
    const { replacements, errors } = findOverrides(roots[0], roots, targets);
    const found = findRedefinitions({ roots, targets, replacements, unloaded });
    this.errors.push(...errors, ...found.errors);
    const homes = [...replacements].flatMap(([{ ownerDocument }, node]) =>
      [node, ...schemaNodes(node)].map((n) => [n, ownerDocument.documentElement] as const),
    );
    return {
      roots,
      nodes: roots.flatMap((root) => schemaNodes(root, replacements)),
      homes: new Map(homes),
      unloaded,
      redefinitions: found.redefinitions,
      isResolved: true,
    };
  }

  private import(node: Element, base: string | undefined): void {
    const namespace = node.getAttribute("namespace")?.trim();
    const location = locationOf(node, base);
    const text = this.ask({ location, base, namespace });
    if (text === undefined) {
      (location === undefined ? this.unlocated : this.unloaded).add(namespace ?? "");
      return;
    }
    const { root } = this.documentOf(text, location, namespace);
    this.targets.set(node, root);
    const found = targetNamespaceOf(root);
    if (found === (namespace ?? "")) return;
    const reason = `gives a schema with another target namespace: "${found}"`;
    this.errors.push(invalid(`${tagOf(node)} ${reason}.`, found));
  }

  /** Structures 1.1, 4.2.3 to 4.2.5: Inclusion, Redefinition, and Override Constraints and Semantics. */
  private include(node: Element, { root, location: base }: Loaded): void {
    const location = locationOf(node, base);
    const text = this.ask({ location, base });
    const namespace = targetNamespaceOf(root);
    if (text === undefined) {
      this.unloaded.add(namespace); // No error, unless something in it is redefined (Structures 1.1, 4.2.3 to 4.2.5)
      if (node.localName === "redefine" && childrenOf(node).length > 0)
        this.errors.push(
          invalid(
            `${tagOf(node)} redefines a part of "${location}", which is not there.`,
            location ?? "",
          ),
        );
      return;
    }
    const part = this.partOf(text, location, namespace).root;
    this.targets.set(node, part);
    const found = targetNamespaceOf(part);
    if (found === namespace) return;
    const reason = `gives a schema with another target namespace: "${found}"`;
    this.errors.push(invalid(`${tagOf(node)} ${reason}.`, found));
  }

  /** An included document. One without a target namespace counts once for each namespace that it gets. */
  private partOf(text: string, location: string | undefined, namespace: string): Loaded {
    const known = this.loaded.get(text);
    if (known && (!namespace || targetNamespaceOf(known.root))) return known;
    const key = `${namespace} ${text}`;
    const adopted = this.loaded.get(key);
    if (adopted) return adopted;
    const document = { root: this.read(text, location ?? namespace), location };
    const isAdopted = namespace !== "" && targetNamespaceOf(document.root) === "";
    if (isAdopted) adoptNamespace(document.root, namespace);
    this.loaded.set(isAdopted ? key : text, document);
    return document;
  }

  private documentOf(text: string, location?: string, namespace = "no namespace"): Loaded {
    const known = this.loaded.get(text);
    if (known) return known;
    const document = { root: this.read(text, location ?? namespace), location };
    this.loaded.set(text, document);
    return document;
  }
}

/** Reads a schema and the documents that it asks the caller for (ADR-036). */
export class SchemaLoader {
  constructor(
    private xmlParser: XMLParser,
    private xsdVersion: XsdVersion,
    private resolveSchema?: ResolveSchema,
  ) {}

  /** Throws an Error when the schema is not XML, and a SchemaInvalidError when another document is not. */
  load(xsd: string): { documents: SchemaDocuments; errors: ValidationError[] } {
    const root = this.read(xsd);
    const { resolveSchema } = this;
    if (resolveSchema)
      return new Loading(
        { root },
        xsd,
        (text, location) => this.read(text, location),
        (request) => this.ask(resolveSchema, request),
      );
    const documents = {
      roots: [root],
      nodes: schemaNodes(root),
      homes: new Map(),
      unloaded: unloadedNamespaces(root),
      redefinitions: {
        globals: directChildElements(root),
        originals: new Map(),
        restricted: new Map(),
      },
      isResolved: false,
    };
    return { documents, errors: [] };
  }

  private read(text: string, location?: string): Element {
    const root = this.parse(text, location);
    if (location !== undefined) setLocation(root, location);
    throwIfAny(removeExcludedNodes(root.ownerDocument, this.xsdVersion));
    return root;
  }

  private parse(text: string, location?: string): Element {
    try {
      const { documentElement } = this.xmlParser.parse(text);
      if (!documentElement) throw new Error("Invalid XML: No document element found.");
      return documentElement;
    } catch (error) {
      if (location === undefined) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      const message = `XSD parse error in "${location}": ${reason}`;
      throw new SchemaInvalidError([{ code: "PARSE_ERROR", message, actual: location }]);
    }
  }

  private ask(resolveSchema: ResolveSchema, request: SchemaRequest): string | undefined {
    try {
      const text: unknown = resolveSchema(request);
      if (text === undefined || typeof text === "string") return text;
      throw new TypeError(
        "resolveSchema must return the text of a schema or undefined, and not a Promise: load the texts first.",
      );
    } catch (error) {
      throw new ResolverError(error);
    }
  }
}
