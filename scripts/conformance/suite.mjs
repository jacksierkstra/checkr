// The W3C XSD test suite: fetching it, and turning its metadata into a flat list of tests.
// The suite is W3C-licensed and holds 42,000 files, so it is downloaded, never committed.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SUITE_REPO = "https://github.com/w3c/xsdtests.git";
/** Pinned: moving it changes which tests run, so the baseline must be rebuilt with it. */
export const SUITE_COMMIT = "7bc3365c652a322f3d762021b3879eb92dae7e30";

const XLINK = "http://www.w3.org/1999/xlink";
const XSD = "http://www.w3.org/2001/XMLSchema";
/** Schema constructs that pull in another document, and that checkr does not support yet (ADR-036). */
const UNSUPPORTED = ["redefine", "override"];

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
  return statSync(full, { throwIfNoEntry: false })?.isFile() ? decode(readFileSync(full)) : null;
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

const isRelative = (location) => !/^([a-z][a-z0-9+.-]*:|\/)/i.test(location);

/** The root of a schema, or null when it is malformed: then checkr judges it. */
function rootOf(xsd, parse) {
  try {
    return parse(xsd).documentElement;
  } catch {
    return null;
  }
}

/** Whether a schema, or one that it imports or includes, has a construct that checkr does not support yet. */
function isUnsupported(file, { read, parse }, seen = new Set()) {
  if (seen.has(file)) return false;
  seen.add(file);
  const xsd = read(file);
  const root = xsd === null ? null : rootOf(xsd, parse);
  if (!root) return false;
  const constructs = Array.from(root.childNodes).filter((n) => n.namespaceURI === XSD);
  if (constructs.some((n) => UNSUPPORTED.includes(n.localName))) return true;
  return constructs
    .filter((n) => ["import", "include"].includes(n.localName) && n.hasAttribute("schemaLocation"))
    .map((n) => n.getAttribute("schemaLocation").trim())
    .filter(isRelative)
    .some((location) => isUnsupported(path.posix.join(path.posix.dirname(file), location), { read, parse }, seen));
}

/** Supplies the files of the suite, by a location relative to `dir`. A URL, or an import without a location, is not supplied. */
const resolverIn =
  (dir, read) =>
  ({ location }) =>
    location !== undefined && isRelative(location) ? (read(path.posix.join(dir, location)) ?? undefined) : undefined;

const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** A schema that imports each of the files: what a test with several schema documents stands for. */
function importing(files, { read, parse }) {
  const imports = files.map((file) => {
    const namespace = rootOf(read(file), parse)?.getAttribute("targetNamespace")?.trim();
    return `<xs:import ${namespace ? `namespace="${escape(namespace)}" ` : ""}schemaLocation="${escape(file)}"/>`;
  });
  return `<xs:schema xmlns:xs="${XSD}" targetNamespace="urn:checkr:all">${imports.join("")}</xs:schema>`;
}

/** The group's schema as { xsd, resolveSchema, expected }, or { skip: reason }. */
function groupSchema(schemaTests, resolve, io) {
  const docs = [...new Set(schemaTests.flatMap((t) => children(t, "schemaDocument").map(resolve)))];
  if (docs.length === 0) return { skip: "no schema document" };
  if (docs.some((doc) => io.read(doc) === null)) return { skip: "file missing from the suite" };
  if (docs.some((doc) => isUnsupported(doc, io))) return { skip: "redefine or override (CK-078, CK-079)" };
  const expected = expectedValidity(schemaTests[0], io.version);
  if (docs.length > 1) return { xsd: importing(docs, io), resolveSchema: resolverIn("", io.read), expected };
  return { xsd: io.read(docs[0]), resolveSchema: resolverIn(path.posix.dirname(docs[0]), io.read), expected };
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
