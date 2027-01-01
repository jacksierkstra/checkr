import { NAME_CHAR, NAME_START } from "@lib/xsd/utils/xsdPattern.js";
import { XPathStaticError } from "@lib/xsd/xpath/error.js";

const NCNAME = `(?!:)[${NAME_START}](?:(?!:)[${NAME_CHAR}])*`;

/** The terminal symbols of XPath 2.0, A.2. Where two match, the longest is first. */
const TOKEN = new RegExp(
  [
    String.raw`(?<double>(?:\d+(?:\.\d*)?|\.\d+)[eE][+\-]?\d+)`,
    String.raw`(?<decimal>\d+\.\d*|\.\d+)`,
    String.raw`(?<integer>\d+)`,
    `(?<string>"(?:[^"]|"")*"|'(?:[^']|'')*')`,
    String.raw`(?<wildcard>\*:${NCNAME}|${NCNAME}:\*)`,
    `(?<name>${NCNAME}(?::${NCNAME})?)`,
    String.raw`(?<symbol>\.\.|\/\/|::|<<|>>|<=|>=|!=|[()[\],@$+\-*\/|=<>.?])`,
  ].join("|"),
  "uy",
);

const SPACE = /[ \t\r\n]*/y;
const COMMENT_EDGE = /\(:|:\)/g;

type NumberType = "double" | "decimal" | "integer";
type TokenType = NumberType | "string" | "wildcard" | "name" | "symbol" | "end";

interface Token {
  type: TokenType;
  /** As written: a string has its quotes. */
  text: string;
  start: number;
}

export const isNumber = (token: Token): token is Token & { type: NumberType } =>
  ["double", "decimal", "integer"].includes(token.type);

const endOf = ({ start, text }: Token): number => start + text.length;

/** [77] Comment: one may contain another. Returns where it ends. */
const endOfComment = (text: string, start: number): number => {
  let depth = 0;
  COMMENT_EDGE.lastIndex = start;
  for (let edge = COMMENT_EDGE.exec(text); edge; edge = COMMENT_EDGE.exec(text)) {
    depth += edge[0] === "(:" ? 1 : -1;
    if (depth === 0) return COMMENT_EDGE.lastIndex;
  }
  throw new XPathStaticError(`The comment at position ${start + 1} has no end.`);
};

const skipIgnorable = (text: string, start: number): number => {
  SPACE.lastIndex = start;
  SPACE.exec(text);
  const at = SPACE.lastIndex;
  return text.startsWith("(:", at) ? skipIgnorable(text, endOfComment(text, at)) : at;
};

const readToken = (text: string, start: number): Token => {
  TOKEN.lastIndex = start;
  const groups = Object.entries(TOKEN.exec(text)?.groups ?? {});
  const found = groups.find(([, value]) => value !== undefined);
  if (found) return { type: found[0] as TokenType, text: found[1], start };
  const character = String.fromCodePoint(text.codePointAt(start)!);
  throw new XPathStaticError(
    /["']/.test(character)
      ? `The string at position ${start + 1} has no end.`
      : `The character ${character} at position ${start + 1} is not allowed there.`,
  );
};

const tokenize = (text: string): Token[] => {
  const tokens: Token[] = [];
  let at = skipIgnorable(text, 0);
  while (at < text.length) {
    const token = readToken(text, at);
    const previous = tokens.at(-1);
    // A.2.2: `10div 3` is an error, because nothing separates the number from the name
    if (previous && isNumber(previous) && token.type === "name" && at === endOf(previous))
      throw new XPathStaticError(`A space is missing between ${previous.text} and ${token.text}.`);
    tokens.push(token);
    at = skipIgnorable(text, endOf(token));
  }
  return [...tokens, { type: "end", text: "", start: text.length }];
};

/** The tokens of one expression, with the place that the parser has reached. */
export class TokenReader {
  private readonly tokens: Token[];
  private at = 0;

  constructor(expression: string) {
    this.tokens = tokenize(expression);
  }

  /** The next token, or one after it. After the last token comes the end, always. */
  peek(offset = 0): Token {
    return this.tokens[Math.min(this.at + offset, this.tokens.length - 1)];
  }

  /** Whether the next tokens are these symbols and words. A word is not reserved: the place decides what it is. */
  is(...texts: string[]): boolean {
    return texts.every((text, offset) => {
      const token = this.peek(offset);
      return (token.type === "symbol" || token.type === "name") && token.text === text;
    });
  }

  accept(...texts: string[]): boolean {
    const found = this.is(...texts);
    if (found) this.at += texts.length;
    return found;
  }

  expect(text: string): void {
    if (!this.accept(text)) this.fail(text);
  }

  next(): Token {
    const token = this.peek();
    this.at += 1;
    return token;
  }

  name(expected: string): string {
    return this.peek().type === "name" ? this.next().text : this.fail(expected);
  }

  /** Reports that the next token is not what the grammar has here. */
  fail(expected: string): never {
    const { type, text, start } = this.peek();
    const found = type === "end" ? "the expression ends" : `found ${text} at position ${start + 1}`;
    throw new XPathStaticError(`Expected ${expected}, but ${found}.`);
  }
}
