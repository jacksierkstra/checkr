// XML 1.0 (fifth edition), productions 4 and 4a, as the inside of a character class
const NAME_START = String.raw`:A-Z_a-z\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{2FF}\u{370}-\u{37D}\u{37F}-\u{1FFF}\u{200C}\u{200D}\u{2070}-\u{218F}\u{2C00}-\u{2FEF}\u{3001}-\u{D7FF}\u{F900}-\u{FDCF}\u{FDF0}-\u{FFFD}\u{10000}-\u{EFFFF}`;
const NOT_NAME_START = String.raw`\u{0}-9;-@\[-\^\x60\{-\u{BF}\u{D7}\u{F7}\u{300}-\u{36F}\u{37E}\u{2000}-\u{200B}\u{200E}-\u{206F}\u{2190}-\u{2BFF}\u{2FF0}-\u{3000}\u{D800}-\u{F8FF}\u{FDD0}-\u{FDEF}\u{FFFE}\u{FFFF}\u{F0000}-\u{10FFFF}`;
const NAME_CHAR = String.raw`${NAME_START}\-.0-9\u{B7}\u{300}-\u{36F}\u{203F}\u{2040}`;
const NOT_NAME_CHAR = String.raw`\u{0}-,\/;-@\[-\^\x60\{-\u{B6}\u{B8}-\u{BF}\u{D7}\u{F7}\u{37E}\u{2000}-\u{200B}\u{200E}-\u{203E}\u{2041}-\u{206F}\u{2190}-\u{2BFF}\u{2FF0}-\u{3000}\u{D800}-\u{F8FF}\u{FDD0}-\u{FDEF}\u{FFFE}\u{FFFF}\u{F0000}-\u{10FFFF}`;

const ESCAPES: Record<string, string> = {
  "\\i": NAME_START,
  "\\I": NOT_NAME_START,
  "\\c": NAME_CHAR,
  "\\C": NOT_NAME_CHAR,
  // XSD excludes the underscore, JavaScript includes it: kept, because schemas rely on it
  "\\w": String.raw`\p{L}\p{M}\p{N}\p{S}_`,
};

const translateEscapes = (pattern: string): string => {
  let inClass = false;
  return pattern.replace(/\\.|[[\]]/gs, (token) => {
    if (token === "[" || token === "]") inClass = token === "[";
    const chars = ESCAPES[token];
    if (!chars) return token;
    return inClass ? chars : `[${chars}]`;
  });
};

/**
 * The regular expression for an XSD pattern: \i, \c, \w and \p{..} work. A pattern that this does not cover
 * is read as a plain JavaScript one. Throws a SyntaxError when it is not that either.
 */
export const patternToRegExp = (pattern: string): RegExp => {
  try {
    return new RegExp(translateEscapes(pattern), "u");
  } catch {
    return new RegExp(pattern);
  }
};
