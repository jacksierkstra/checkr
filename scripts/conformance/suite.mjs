// The W3C XSD test suite: fetching it, and turning its metadata into a flat list of tests.
// The suite is W3C-licensed and holds 42,000 files, so it is downloaded, never committed.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SUITE_REPO = "https://github.com/w3c/xsdtests.git";
/** Pinned: moving it changes which tests run, so the baseline must be rebuilt with it. */
export const SUITE_COMMIT = "7bc3365c652a322f3d762021b3879eb92dae7e30";

const XLINK = "http://www.w3.org/1999/xlink";
const XSD = "http://www.w3.org/2001/XMLSchema";
/** Schema constructs that pull in another document (ADR-009), plus their XSD 1.1 sibling. */
const COMPOSITION = ["import", "include", "redefine", "override"];

/** Download the pinned commit into `dir`, unless it is there already. Git verifies the content. */
export function fetchSuite(dir) {
  const git = (...args) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  const must = (...args) => {
    const r = git(...args);
    if (r.status !== 0) throw new Error(`git ${args[0]} failed for the W3C suite: ${(r.stderr || r.error?.message || "").trim()}`);
  };
  // Without its own .git, git would answer for the repository around `dir`.
  if (existsSync(path.join(dir, ".git"))) {
    if (git("rev-parse", "HEAD").stdout.trim() === SUITE_COMMIT) return false;
  } else {
    mkdirSync(dir, { recursive: true });
    must("init", "--quiet");
  }
  must("config", "core.autocrlf", "false");
  must("fetch", "--quiet", "--depth", "1", SUITE_REPO, SUITE_COMMIT);
  must("checkout", "--quiet", "--force", "--detach", SUITE_COMMIT);
  return true;
}

/** Decode by byte order mark, else by the encoding in the XML declaration, else as UTF-8. */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const declared = /^<\?xml[^>]*encoding=["']([\w.-]+)["']/.exec(bytes.subarray(0, 200).toString("latin1"))?.[1];
  if (declared && /^(iso-8859|windows-)/i.test(declared)) return new TextDecoder(declared).decode(bytes);
  return new TextDecoder().decode(bytes);
}

/** A reader of suite files by suite-relative path; null when the file does not exist. */
export const reader = (dir) => (file) => {
  const full = path.join(dir, file);
  return existsSync(full) ? decode(readFileSync(full)) : null;
};

const children = (el, name) => Array.from(el.childNodes).filter((n) => n.nodeType === 1 && n.localName === name);

/** `version` lists the XSD versions something applies to; without a 1.x token it applies to all. */
function appliesTo(el, version) {
  const versions = (el.getAttribute("version") ?? "").split(/\s+/).filter((v) => /^1\.\d$/.test(v));
  return versions.length === 0 || versions.includes(version);
}

/** "valid" or "invalid"; null when the suite gives no single verdict for the version. */
function expectedValidity(test, version) {
  const found = new Set(
    children(test, "expected")
      .filter((e) => appliesTo(e, version))
      .map((e) => e.getAttribute("validity")),
  );
  const [only] = found;
  return found.size === 1 && ["valid", "invalid"].includes(only) ? only : null;
}

function composesDocuments(xsd, parse) {
  let root;
  try {
    root = parse(xsd).documentElement;
  } catch {
    return false; // Malformed: let checkr judge it.
  }
  return Array.from(root.childNodes).some((n) => n.namespaceURI === XSD && COMPOSITION.includes(n.localName));
}

/** The group's one schema as { xsd, expected }, or { skip: reason }. */
function groupSchema(schemaTests, resolve, { read, parse, version }) {
  const docs = schemaTests.flatMap((t) => children(t, "schemaDocument").map(resolve));
  if (docs.length === 0) return { skip: "no schema document" };
  if (docs.length > 1) return { skip: "several schema documents (ADR-009)" };
  const xsd = read(docs[0]);
  if (xsd === null) return { skip: "file missing from the suite" };
  if (composesDocuments(xsd, parse)) return { skip: "import, include, redefine or override (ADR-009)" };
  return { xsd, expected: expectedValidity(schemaTests[0], version) };
}

function describeTest(test, inScope, schema, { resolve, read, version }) {
  if (!inScope || !appliesTo(test, version)) return { skip: "only for another version of XSD" };
  const expected = expectedValidity(test, version);
  if (!expected) return { skip: "no single expected result" };
  if (schema.skip) return { skip: schema.skip };
  if (test.localName === "schemaTest") return { kind: "schema", expected, schema };
  const xml = read(resolve(children(test, "instanceDocument")[0]));
  return xml === null ? { skip: "file missing from the suite" } : { kind: "instance", expected, schema, xml };
}

/**
 * Every test in one test set file, as { set, id, kind, expected, schema, xml? } or { set, id, skip }.
 * Tests of one group share one `schema` object. `io` is { read(file), parse(xml), version }: "1.0" or "1.1" of XSD.
 */
export function* testsInSet(set, io) {
  const { read, version } = io;
  const root = io.parse(read(set)).documentElement;
  const resolve = (el) => path.posix.join(path.posix.dirname(set), el.getAttributeNS(XLINK, "href"));
  const seen = new Map();
  for (const group of children(root, "testGroup")) {
    const schemaTests = children(group, "schemaTest");
    const schema = groupSchema(schemaTests.filter((t) => appliesTo(t, version)), resolve, io);
    const inScope = appliesTo(root, version) && appliesTo(group, version);
    for (const test of [...schemaTests, ...children(group, "instanceTest")]) {
      const name = `${group.getAttribute("name")}/${test.getAttribute("name")}`;
      const count = (seen.get(name) ?? 0) + 1;
      seen.set(name, count);
      const id = count > 1 ? `${name}#${count}` : name;
      yield { set, id, ...describeTest(test, inScope, schema, { resolve, read, version }) };
    }
  }
}

/** Test set files named by suite.xml, in order. */
export const testSets = ({ read, parse }) =>
  children(parse(read("suite.xml")).documentElement, "testSetRef").map((r) => path.posix.normalize(r.getAttributeNS(XLINK, "href")));
