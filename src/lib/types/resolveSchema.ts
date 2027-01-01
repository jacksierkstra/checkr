/** What a schema document asks for with an xs:import (ADR-036). */
export interface SchemaRequest {
  /** The `schemaLocation`, resolved against `base`; undefined when there is none. */
  location?: string;
  /** The location of the document that asks; undefined for the schema that was passed to `validate()`. */
  base?: string;
  /** The namespace of the xs:import; undefined when it has none. */
  namespace?: string;
}

/** Gives the text of a schema document, or undefined when the caller does not supply it. */
export type ResolveSchema = (request: SchemaRequest) => string | undefined;
