import { DOMParser as XmldomDOMParser } from "@xmldom/xmldom";
import { XMLDocument } from "@lib/types/xml.js";

export interface XMLParser {
  parse(xml: string): XMLDocument;
}

type DOMParserLike = {
  parseFromString(xml: string, mimeType: string): Document;
};

/** The characters that XML 1.0 does not allow anywhere (production 2). */
const NOT_ALLOWED = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/u;

/** Where a character reference is plain text. */
const LITERAL = /<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\?[^]*?\?>/g;

const REFERENCE = /&#(?:x([0-9a-fA-F]+)|([0-9]+));/g;

/** Throws for a character that XML does not allow, also as a reference. XML 1.1 allows a reference to more of them. */
const checkCharacters = (xml: string): void => {
  const found = NOT_ALLOWED.exec(xml);
  if (found) throw new Error(`Character not allowed in XML at position ${found.index}`);
  if (/^<\?xml\s+version\s*=\s*["']1\.1["']/.test(xml)) return;
  for (const [reference, hex, decimal] of xml.replace(LITERAL, "").matchAll(REFERENCE)) {
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    if (code > 0x10ffff || NOT_ALLOWED.test(String.fromCodePoint(code)))
      throw new Error(`Character reference ${reference} is not allowed in XML 1.0`);
  }
};

export class XMLParserImpl implements XMLParser {
  parse(xml: string): XMLDocument {
    const parser = this.createDomParser();
    const text = xml.trim();
    const doc = parser.parseFromString(text, "application/xml");

    if (typeof globalThis.DOMParser === "function") {
      const parseError = doc.getElementsByTagName("parsererror")[0];
      if (parseError) {
        throw new Error(parseError.textContent ?? "XML parse error");
      }
    } else {
      checkCharacters(text); // xmldom does not
    }

    return doc;
  }

  private createDomParser(): DOMParserLike {
    if (typeof globalThis.DOMParser === "function") {
      return new globalThis.DOMParser();
    }

    return new XmldomDOMParser({
      onError: (_level, message) => {
        throw new Error(message);
      },
    }) as unknown as DOMParserLike;
  }
}
