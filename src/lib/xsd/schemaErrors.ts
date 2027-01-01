import { ValidationError } from "@lib/types/validation.js";

/** The mistakes in a schema. */
export class SchemaInvalidError extends Error {
  constructor(readonly errors: ValidationError[]) {
    super(errors.map(({ message }) => message).join("\n"));
  }
}

/** Holds an error of `resolveSchema`, which the caller of `validate()` gets as it is (ADR-036). */
export class ResolverError extends Error {
  constructor(readonly thrown: unknown) {
    super("resolveSchema failed.");
  }
}

export const throwIfAny = (...found: ValidationError[][]): void => {
  const errors = found.flat();
  if (errors.length > 0) throw new SchemaInvalidError(errors);
};
