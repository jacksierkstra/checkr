import { XsdVersion } from "@lib/types/xsdVersion.js";
import { UNICODE_BLOCKS } from "@lib/xsd/utils/unicodeBlocks.js";

// XML 1.0 (fifth edition), productions 4 and 4a, as the inside of a character class
export const NAME_START = String.raw`:A-Z_a-z\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{2FF}\u{370}-\u{37D}\u{37F}-\u{1FFF}\u{200C}\u{200D}\u{2070}-\u{218F}\u{2C00}-\u{2FEF}\u{3001}-\u{D7FF}\u{F900}-\u{FDCF}\u{FDF0}-\u{FFFD}\u{10000}-\u{EFFFF}`;
const NOT_NAME_START = String.raw`\u{0}-9;-@\[-\^\x60\{-\u{BF}\u{D7}\u{F7}\u{300}-\u{36F}\u{37E}\u{2000}-\u{200B}\u{200E}-\u{206F}\u{2190}-\u{2BFF}\u{2FF0}-\u{3000}\u{D800}-\u{F8FF}\u{FDD0}-\u{FDEF}\u{FFFE}\u{FFFF}\u{F0000}-\u{10FFFF}`;
export const NAME_CHAR = String.raw`${NAME_START}\-.0-9\u{B7}\u{300}-\u{36F}\u{203F}\u{2040}`;
const NOT_NAME_CHAR = String.raw`\u{0}-,\/;-@\[-\^\x60\{-\u{B6}\u{B8}-\u{BF}\u{D7}\u{F7}\u{37E}\u{2000}-\u{200B}\u{200E}-\u{203E}\u{2041}-\u{206F}\u{2190}-\u{2BFF}\u{2FF0}-\u{3000}\u{D800}-\u{F8FF}\u{FDD0}-\u{FDEF}\u{FFFE}\u{FFFF}\u{F0000}-\u{10FFFF}`;

/** Escapes that JavaScript lacks or defines differently, as the inside of a character class. */
const ESCAPES: Record<string, string> = {
  "\\i": NAME_START,
  "\\I": NOT_NAME_START,
  "\\c": NAME_CHAR,
  "\\C": NOT_NAME_CHAR,
  "\\d": String.raw`\p{Nd}`,
  "\\D": String.raw`\P{Nd}`,
  "\\s": String.raw`\t\n\r\u{20}`,
  "\\S": String.raw`\u{0}-\u{8}\u{B}\u{C}\u{E}-\u{1F}\u{21}-\u{10FFFF}`,
  // Unlike in JavaScript, the underscore is not in it: that is punctuation
  "\\w": String.raw`\p{L}\p{M}\p{N}\p{S}`,
  "\\W": String.raw`\p{P}\p{Z}\p{C}`,
};

const TOKENS = /\\[pP]\{[^}]*\}|\\[^]|[^]/gu;

/**
 * The escapes of XSD, but for \p{Is..}. A backslash before any other character than a letter or digit is one too:
 * XSD leaves `\/` undefined, and schemas rely on it.
 */
const ESCAPE =
  /^\\(?:[nrtsSiIcCdDwW]|[^A-Za-z0-9]|[pP]\{(?:L[ultmo]?|M[nce]?|N[dlo]?|P[cdseifo]?|Z[slp]?|S[mcko]?|C[cfon]?)\})$/u;

const codePoint = (code: number): string => `\\u{${code.toString(16)}}`;

/**
 * The inside of a character class for \p{Is..} or \P{Is..}; undefined for any other token. In 1.1 both match every
 * character when the block is not known (Datatypes 1.1, G.4.2.4).
 */
const blockChars = (token: string, version: XsdVersion): string | undefined => {
  const [, kind, name] = /^\\([pP])\{Is([A-Za-z0-9-]+)\}$/.exec(token) ?? [];
  if (!name) return undefined;
  if (!Object.hasOwn(UNICODE_BLOCKS, name))
    return version === "1.1" ? String.raw`\u{0}-\u{10FFFF}` : undefined;
  const [first, last] = UNICODE_BLOCKS[name];
  if (kind === "p") return `${codePoint(first)}-${codePoint(last)}`;
  const before = first > 0 ? `${codePoint(0)}-${codePoint(first - 1)}` : "";
  return `${before}${codePoint(last + 1)}-${codePoint(0x10ffff)}`;
};

const setChars = (token: string, version: XsdVersion): string | undefined =>
  ESCAPES[token] ?? blockChars(token, version);

/** A token for one character, such as `^` or `\-`, without its special meaning. Others stay as they are. */
const literal = (token: string): string => {
  const [, escaped, plain] = /^(?:\\([^A-Za-z0-9])|([^\\]))$/u.exec(token) ?? [];
  const char = escaped ?? plain;
  return char ? codePoint(char.codePointAt(0)!) : token;
};

/**
 * Whether the hyphen that this token is, or that follows it, needs a backslash. In 1.0 a plain hyphen is first or last
 * in a class. In 1.1 it can be anywhere but at the start or end of a range (Datatypes 1.1, G.4.1).
 */
const isWrongHyphen = (
  token: string,
  rest: string[],
  isFirst: boolean,
  version: XsdVersion,
): boolean => {
  const next = rest.slice(0, 3).join("");
  if (version === "1.0") return token === "-" && !isFirst && !/^(\]|-\[)/.test(next);
  if (setChars(token, version) || !/^-(?!\[|\]|-\[)/.test(next)) return false;
  return token === "-" || rest[1] === "-";
};

/**
 * Takes the tokens of a character class, whose `[` is already gone. JavaScript has no subtraction without the
 * `v` flag: `[a-[b]]` becomes "not b, then a". What JavaScript allows and XSD does not is a SyntaxError.
 */
const translateClass = (tokens: string[], version: XsdVersion): string => {
  const negation = tokens[0] === "^" ? tokens.shift() : "";
  let chars = "";
  let excluded = "";
  while (tokens.length > 0 && tokens[0] !== "]") {
    const token = tokens.shift()!;
    const set = setChars(token, version);
    if (token === "-" && tokens[0] === "[") {
      tokens.shift();
      excluded = `(?!${translateClass(tokens, version)})`;
      break;
    }
    if (token === "[" || isWrongHyphen(token, tokens, !chars, version))
      throw new SyntaxError(`A ${token} at this place in a character class needs a backslash`);
    if (!set && token !== "-" && tokens[0] === "-" && !["[", "]", "-"].includes(tokens[1])) {
      tokens.shift();
      chars += `${literal(token)}-${literal(tokens.shift() ?? "")}`;
    } else {
      chars += set ?? literal(token);
    }
  }
  if (!chars || tokens.shift() !== "]") throw new SyntaxError("Empty or unclosed character class");
  return `(?:${excluded}[${negation}${chars}])`;
};

const translateToken = (token: string, rest: string[], version: XsdVersion): string => {
  if (token === "[") return translateClass(rest, version);
  if (token === ".") return String.raw`[^\n\r]`;
  // JavaScript gives `a*?` and `(?:a)` a meaning, but has none for these
  if (token === "?") return "{0,1}";
  if (/^(?:[\^$]|\\[^A-Za-z0-9])$/u.test(token)) return literal(token);
  const set = setChars(token, version);
  return set ? `[${set}]` : token;
};

/** A schema uses a pattern for every value of its type. Limited, because one process can read many schemas. */
const COMPILED = { "1.0": new Map<string, RegExp>(), "1.1": new Map<string, RegExp>() };
const MAX_COMPILED = 500;

/** What a token outside a character class means in a dialect, where that differs from XSD. */
type Dialect = (token: string, previous: string) => string | undefined;

/** The source of a JavaScript expression with the `u` flag. Throws a SyntaxError for an escape that is not known. */
export const translatePattern = (
  pattern: string,
  dialect: Dialect = () => undefined,
  version: XsdVersion = "1.0",
): string => {
  const tokens = pattern.match(TOKENS) ?? [];
  const isUnknown = (token: string): boolean =>
    token.startsWith("\\") &&
    !ESCAPE.test(token) &&
    !blockChars(token, version) &&
    !dialect(token, "");
  const unknown = tokens.find(isUnknown);
  if (unknown) throw new SyntaxError(`Unknown escape ${unknown}`);
  let source = "";
  let previous = "";
  while (tokens.length > 0) {
    const token = tokens.shift()!;
    source += dialect(token, previous) ?? translateToken(token, tokens, version);
    previous = token;
  }
  return source;
};

const compile = (pattern: string, version: XsdVersion): RegExp => {
  const source = translatePattern(pattern, undefined, version);
  // Compiled on its own first: the group around it would make `a)(b` correct
  return new RegExp(`^(?:${new RegExp(source, "u").source})$`, "u");
};

/**
 * The regular expression for an XSD pattern (Datatypes 1.0, appendix F, or 1.1, appendix G). It matches the whole value.
 * Throws a SyntaxError for a pattern that XSD does not allow.
 */
export const patternToRegExp = (pattern: string, version: XsdVersion = "1.0"): RegExp => {
  const compiled = COMPILED[version];
  let expression = compiled.get(pattern);
  if (!expression) {
    expression = compile(pattern, version);
    if (compiled.size >= MAX_COMPILED) compiled.clear();
    compiled.set(pattern, expression);
  }
  return expression;
};
