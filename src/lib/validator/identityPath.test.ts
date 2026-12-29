import { selectNodes } from "./identityPath";

const root = new DOMParser().parseFromString(
  `<r xmlns:q="urn:q" id="0">
    <a id="1" q:id="2"><b id="3"><a id="4"/></b></a>
    <q:a id="5"/>
    <b id="6"/>
  </r>`,
  "application/xml",
).documentElement;

/** The value of each attribute that is selected, and the id of each element. */
const ids = (xpath: string, namespaces: Record<string, string> = {}): (string | null)[] =>
  selectNodes(root, xpath, {
    namespaceOf: (prefix) => namespaces[prefix] ?? null,
    attributesOf: (node) =>
      Array.from(node.attributes)
        .filter(({ prefix }) => prefix !== "xmlns")
        .map(({ namespaceURI, localName }) => `${namespaceURI ?? ""} ${localName}`),
  }).map(({ node, attribute = " id" }) => {
    const [namespace, localName] = attribute.split(" ");
    return node.getAttributeNS(namespace || null, localName);
  });

describe("selectNodes", () => {
  it.each([
    [".", ["0"]],
    ["a", ["1"]],
    ["./a/b", ["3"]],
    ["child::a / child::b", ["3"]],
    ["*", ["1", "5", "6"]],
    [".//a", ["1", "4"]],
    [". // b", ["3", "6"]],
    [".//b", ["3", "6"]],
    [".//.", ["0", "1", "3", "4", "5", "6"]],
    ["a | b", ["1", "6"]],
    ["a | .//a", ["1", "4"]],
    ["@id", ["0"]],
    ["@*", ["0"]],
    ["a/@id", ["1"]],
    ["a/attribute::id", ["1"]],
    [".//a/@id", ["1", "4"]],
  ])("selects %s", (xpath, expected) => {
    expect(ids(xpath).sort()).toEqual(expected);
  });

  it("resolves prefixes with the given namespaces, not those of the document", () => {
    const namespaces = { p: "urn:q" };
    expect(ids("p:a", namespaces)).toEqual(["5"]);
    expect(ids("p:*", namespaces)).toEqual(["5"]);
    expect(ids("a/@p:id", namespaces)).toEqual(["2"]);
    expect(ids("q:a", namespaces)).toEqual([]);
  });

  it.each(["", "/r/a", "//a", "a[1]", "a/", "@id/a", "text()", "parent::a", "..", "a b"])(
    "selects nothing for %j, which XSD does not allow",
    (xpath) => {
      expect(ids(xpath)).toEqual([]);
    },
  );
});
