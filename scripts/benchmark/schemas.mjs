// The published schemas that the benchmark uses. Their licences differ and not all of them clearly allow redistribution,
// so they are downloaded once and never committed. The checksum pins the content, wherever it is served from.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const GITHUB = "https://raw.githubusercontent.com";
const TIMEOUT_MS = 30_000;

const SCHEMAS = {
  "camt.053": {
    url: `${GITHUB}/genkgo/camt/15f3d03f60ac88a0e49feec611d8343cd5aed4f9/assets/camt.053.001.08.xsd`,
    sha256: "c3cfac080dc31476bde7444b05d00e1b23558d5e44529e58d0ad562e6013873d",
  },
  "pain.001": {
    url: `${GITHUB}/php-sepa-xml/php-sepa-xml/5958e51f25a31fc18050edff1da6e0ce728767d5/doc/ISO20022/pain/001/001/pain.001.001.09.xsd`,
    sha256: "05440a7e84f695e7dbc6677082f43623cd7393881b76a5e8d648ae21d7d728e3",
  },
  "maven-pom": {
    url: "https://maven.apache.org/xsd/maven-4.0.0.xsd",
    sha256: "7515c6b6feed62595975289a30ab83ef8c6f545798e94c4af2fe3e3da6079a1b",
  },
  gpx: {
    url: "https://www.topografix.com/GPX/1/1/gpx.xsd",
    sha256: "9e4d1988b862edbe556305b130f8f6f1b29864fefd0dc02d5dab04ccdd1f34d6",
  },
};

/** The bytes as text. Throws when they are not the ones that were pinned. */
export function verified(bytes, sha256, source) {
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) throw new Error(`wrong checksum for ${source}: expected ${sha256}, got ${actual}.`);
  return new TextDecoder().decode(bytes);
}

async function download(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new Error(`cannot download ${url}: ${error.cause?.message ?? error.message}`);
  }
}

async function loadSchema(dir, name) {
  const { url, sha256 } = SCHEMAS[name];
  const file = path.join(dir, `${name}.xsd`);
  if (existsSync(file)) return verified(readFileSync(file), sha256, `${file} (delete it to download it again)`);
  const bytes = await download(url);
  const text = verified(bytes, sha256, url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, bytes);
  return text;
}

/** The named schemas as { name: text }, from `dir` or else from the web. */
export async function loadSchemas(dir, names) {
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await loadSchema(dir, name)])));
}
