import { XMLParserImpl } from "@lib/xml/parser";

describe("XML parsing", () => {
  it("should parse a valid XML string.", () => {
    const xml = `<root><child>value</child></root>`;
    const parser = new XMLParserImpl();
    const result = parser["parse"](xml);
    expect(result).toBeDefined();
    expect(result.documentElement?.localName).toBe("root");
  });

  it("should throw an error for an invalid XML string.", () => {
    const xml = `<root`;
    const parser = new XMLParserImpl();
    expect(() => parser["parse"](xml)).toThrow();
  });

  it("should fall back to xmldom when DOMParser is not available.", () => {
    const originalDomParser = globalThis.DOMParser;
    // Simulate a Node.js runtime without a native DOMParser global.
    Object.defineProperty(globalThis, "DOMParser", {
      configurable: true,
      value: undefined,
    });

    try {
      const parser = new XMLParserImpl();
      const result = parser["parse"](`<root><child>value</child></root>`);

      expect(result.documentElement?.localName).toBe("root");
      expect(result.getElementsByTagName("child")[0]?.textContent).toBe("value");
    } finally {
      Object.defineProperty(globalThis, "DOMParser", {
        configurable: true,
        value: originalDomParser,
      });
    }
  });

  describe.each(["native DOMParser", "xmldom, as in Node.js"])("a character, with %s", (dom) => {
    beforeEach(() => {
      if (dom !== "native DOMParser") vi.stubGlobal("DOMParser", undefined);
    });
    afterEach(() => vi.unstubAllGlobals());

    it.each(["\u0001", "&#1;", "&#x1F;", "&#xFFFE;", "&#xD800;"])("rejects %j", (text) => {
      expect(() => new XMLParserImpl().parse(`<r>${text}</r>`)).toThrow();
      expect(() => new XMLParserImpl().parse(`<r a="${text}"/>`)).toThrow();
    });

    it.each(["\t\r\n", "&#9;&#xA;", "\u{1F600}&#x1F600;", "<![CDATA[&#1;]]>", "<!-- &#1; -->"])(
      "accepts %j",
      (text) => {
        expect(() => new XMLParserImpl().parse(`<r>${text}</r>`)).not.toThrow();
      },
    );
  });
});
