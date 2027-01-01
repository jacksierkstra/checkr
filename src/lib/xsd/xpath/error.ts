/** A static error in an XPath expression. `compileXPath` returns its message and never throws it. */
export class XPathStaticError extends Error {}

/** An error during an evaluation, a type error included. `evaluateXPath` returns its message and never throws it. */
export class XPathError extends Error {}
