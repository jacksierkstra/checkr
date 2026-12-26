#!/usr/bin/env node
// Closed-set guardrails. See scripts/guardrails/config.json for what is enforced where.
// harness-version: 3.6.0 (init-harness). The engine (main, diff, seals, render) is generic;
// INVENTORIES, SEALS and INVARIANTS are this repo's rules — write only ones the repo can violate.
//
//   node scripts/guardrails/check.mjs                              check inventories, seals and invariants
//   node scripts/guardrails/check.mjs --update                     drop removed entries; create a missing baseline
//   node scripts/guardrails/check.mjs --update --approve=<brief>   also accept additions, recorded as approvedBy
//   ... --update --approve=<brief> --force                         also re-seal an edited or removed sealed file
//
// Removals never need approval. An addition to an error-severity inventory, a new sealed file and a
// seal change do: --update refuses them, and writes nothing, without --approve naming an existing
// brief. The approval lands in the baseline's `approvedBy` map, so it shows in the diff. Editing a
// baseline by hand, or running --update, to make this check pass is forbidden unless the change was
// approved. Report the violation instead.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { print } from "../lib/print.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const UPDATE = "node scripts/guardrails/check.mjs --update";
const BRIEF_DIRS = ["docs/backlog/active", "docs/backlog/archive"];

// ---- extractors: pure functions, so tests drive them off fixtures ---------------------------

/** Direct npm dependencies, `dev:`-prefixed for devDependencies. Versions are not inventoried. */
export function extractNpmDependencies(pkg) {
  return [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}).map((d) => `dev:${d}`),
  ].sort();
}

/**
 * Direct Maven dependencies (`groupId:artifactId`, `test:`-prefixed for test scope).
 * `<dependencyManagement>` is stripped first: version pins are not direct dependencies.
 */
export function extractMavenDependencies(pomXml) {
  const body = pomXml.replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/g, "");
  return [...body.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)]
    .map(([, d]) => {
      const tag = (t) => d.match(new RegExp(`<${t}>\\s*([^<]+?)\\s*</${t}>`))?.[1];
      return `${tag("scope") === "test" ? "test:" : ""}${tag("groupId")}:${tag("artifactId")}`;
    })
    .sort();
}

/** Names exported by an entry file: `export [type] { a, b as c } from`, `export * from`, declarations. */
export function extractPublicApi(source) {
  const src = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const names = [...src.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)].flatMap(([, list]) =>
    list
      .split(",")
      .map((s) => s.trim().split(/\s+as\s+/).pop())
      .filter(Boolean),
  );
  for (const [, from] of src.matchAll(/export\s+\*[^"']*["']([^"']+)["']/g)) names.push(`* from ${from}`);
  for (const [, name] of src.matchAll(
    /export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:class|function|const|let|var|interface|type|enum)\s+(\w+)/g,
  ))
    names.push(name);
  if (/export\s+default\b/.test(src)) names.push("default");
  return [...new Set(names)].sort();
}

/** Content digest, line-ending independent (CRLF checkouts must not break a seal). */
export function sealDigest(text) {
  return createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");
}

/** `{ "<dir>/<file>": digest }` for every file in `dir` matching `re`. */
export function digestDir(dir, re) {
  const abs = path.join(ROOT, dir);
  if (!existsSync(abs)) return {};
  return Object.fromEntries(
    readdirSync(abs)
      .filter((f) => re.test(f))
      .sort()
      .map((f) => [`${dir}/${f}`, sealDigest(readFileSync(path.join(abs, f), "utf8"))]),
  );
}

// ---- this repo's rules -------------------------------------------------------------------------

/** Closed sets with a baseline JSON beside this script. severity: "error" blocks, "warn" reports. */
export const INVENTORIES = [
  {
    file: "npm-dependencies.json",
    label: "npm dependencies",
    rule: "No new dependency without owner approval (recorded in the task brief's Decision/Outcome).",
    severity: "error",
    extract: () => extractNpmDependencies(JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"))),
  },
  {
    file: "public-api.json",
    label: "public API",
    rule: "src/index.ts exports only Checkr and the public validation types (ADR-021).",
    severity: "error",
    extract: () => extractPublicApi(readFileSync(path.join(ROOT, "src/index.ts"), "utf8")),
  },
];

/**
 * Content-sealed files: editing a sealed file is an error, an unsealed new one a warning. Typical
 * use: applied DB migrations, e.g.
 *   { file: "sealed-migrations.json", label: "migrations",
 *     rule: "Applied migrations are sealed — ship a fix as a new migration.",
 *     extract: () => digestDir("db/migrations", /\.sql$/) }
 */
export const SEALS = [];

/** ADR number without leading zeros, so ADR-0004 and ADR-4 compare equal. */
const adrNum = (s) => String(Number.parseInt(s, 10));

/**
 * A superseded ADR leaves code, config and docs built for the old decision. Each one needs a brief
 * (open or done) that names it — `ADR-NNNN` — so removing the remnants is tracked work, not a hope.
 * Pure: takes `{ file, text }` lists so tests drive it off fixtures.
 */
export function supersededWithoutRemoval(adrs, briefs) {
  const named = new Set(
    briefs.flatMap(({ text }) => [...text.matchAll(/\bADR-?(\d+)\b/gi)].map(([, n]) => adrNum(n))),
  );
  return adrs.flatMap(({ file, text }) => {
    const by = text.match(/^\s*\**status\**\s*:\s*\**\s*superseded by\s+\[?ADR-?(\d+)/im);
    const own = path.basename(file).match(/^(?:ADR-)?(\d+)/i);
    if (!by || !own || named.has(adrNum(own[1]))) return [];
    return [
      `adr: \`${file}\` is superseded by ADR-${by[1]} but no brief names ADR-${own[1]}. Write a brief that removes its remnants (code, config, docs) and names ADR-${own[1]}.`,
    ];
  });
}

/** Every `*.md` file directly in `dir`, as `{ file, text }`. */
export function readMarkdown(dir) {
  const abs = path.join(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ file: `${dir}/${f}`, text: readFileSync(path.join(abs, f), "utf8") }));
}

/** Invariants: no baseline, so --update can never launder a violation. Each returns problem strings. */
export const INVARIANTS = [
  // Delete when the repo has no ADRs or no backlog tracker.
  () =>
    supersededWithoutRemoval(readMarkdown("docs/adr"), [
      ...readMarkdown("docs/backlog/active"),
      ...readMarkdown("docs/backlog/archive"),
    ]),
];

// ---- engine ------------------------------------------------------------------------------------

const isList = (e) => Array.isArray(e);
const isMap = (e) => e !== null && typeof e === "object" && !Array.isArray(e);

/** Parsed baseline; `null` when missing, `undefined` when malformed (not JSON, or bad `entries`). */
function readBaseline(file, valid) {
  const abs = path.join(HERE, file);
  if (!existsSync(abs)) return null;
  try {
    const baseline = JSON.parse(readFileSync(abs, "utf8"));
    return valid(baseline?.entries) ? baseline : undefined;
  } catch {
    return undefined;
  }
}

/** The error for a baseline `readBaseline` could not return. */
const baselineProblem = (x, baseline) =>
  baseline === null
    ? `${x.label}: baseline ${x.file} is missing. Create it with \`${UPDATE}\`.`
    : `${x.label}: baseline ${x.file} is malformed (not JSON with valid \`entries\`). Regenerate it with \`${UPDATE} --force\` (that drops every recorded approval).`;

/** True when a brief `<id>-*.md` exists in the backlog (active or archive). */
export function briefExists(id, root = ROOT) {
  return BRIEF_DIRS.some((dir) => {
    const abs = path.join(root, dir);
    return existsSync(abs) && readdirSync(abs).some((f) => f.startsWith(`${id}-`) && f.endsWith(".md"));
  });
}

/**
 * The `approvedBy` map after an update: kept for entries still present, `approve` for `changed`
 * ones. A baseline from before approvals existed has no map: its entries count as approved by it.
 */
export function approvals(keys, previous = {}, changed = [], approve = "") {
  const fresh = new Set(approve ? changed : []);
  return Object.fromEntries(
    keys.filter((k) => fresh.has(k) || previous[k]).map((k) => [k, fresh.has(k) ? approve : previous[k]]),
  );
}

/** Baseline JSON with fresh entries; `approvedBy` only when non-empty, so old baselines render unchanged. */
function renderBaseline(baseline, entries, approvedBy) {
  const { approvedBy: _old, entries: _entries, ...rest } = baseline;
  const out = { ...rest, entries };
  if (Object.keys(approvedBy).length) out.approvedBy = approvedBy;
  return JSON.stringify(out, null, 2) + "\n";
}

/** An inventory file exactly as `--update` writes it (the `generated` check diffs against this). */
export function renderInventory(inv, approve = "") {
  const baseline = readBaseline(inv.file, isList);
  const actual = inv.extract();
  const base = baseline ?? { $comment: `${inv.label} — closed set. ${inv.rule}`, generatedBy: UPDATE };
  const added = baseline ? diff(actual, baseline.entries).added : [];
  return renderBaseline(base, actual, approvals(actual, baseline?.approvedBy, added, approve));
}

/** A seal file exactly as `--update` writes it (the `generated` check diffs against this). */
export function renderSeal(seal, approve = "") {
  const baseline = readBaseline(seal.file, isMap);
  const actual = seal.extract();
  const base = baseline ?? {
    $comment: `${seal.label} — content-sealed (sha256, LF-normalised). ${seal.rule}`,
    generatedBy: UPDATE,
  };
  const { edited, added } = baseline ? diffSeals(actual, baseline.entries) : { edited: [], added: [] };
  return renderBaseline(base, actual, approvals(Object.keys(actual), baseline?.approvedBy, [...added, ...edited], approve));
}

/**
 * What blocks `--update` for one baseline, as problem strings (empty: it may be written).
 * kind "inventory": additions need `approve` when `gated`. kind "seal": additions need `approve`,
 * edits and removals need `approve` and `force`. A missing baseline is created without approval
 * (first install); a malformed one is only rebuilt with `force`.
 */
export function updateBlockers(kind, label, actual, baseline, { approve = "", force = false, gated = true } = {}) {
  if (baseline === null) return [];
  if (baseline === undefined) {
    return force ? [] : [`${label}: baseline is malformed; rebuilding it drops every approval, so it needs --force.`];
  }
  const fix = `\`${UPDATE} --approve=<brief-id>\``;
  if (kind === "inventory") {
    const { added } = diff(actual, baseline.entries);
    return gated && added.length && !approve
      ? [`${label}: ${added.map((x) => `\`${x}\``).join(", ")} not in the baseline. Accepting needs owner approval: ${fix}.`]
      : [];
  }
  const { edited, added, removed } = diffSeals(actual, baseline.entries);
  const out = [];
  if (added.length && !approve) out.push(`${label}: sealing ${added.join(", ")} needs owner approval: ${fix}.`);
  if ((edited.length || removed.length) && !(approve && force)) {
    out.push(
      `${label}: ${[...edited, ...removed].join(", ")} changed after sealing. Re-sealing needs owner approval and --force: \`${UPDATE} --approve=<brief-id> --force\`.`,
    );
  }
  return out;
}

/** Compare actual `{file: digest}` against sealed `{file: digest}`. */
export function diffSeals(actual, sealed) {
  return {
    edited: Object.keys(actual).filter((f) => f in sealed && sealed[f] !== actual[f]),
    added: Object.keys(actual).filter((f) => !(f in sealed)),
    removed: Object.keys(sealed).filter((f) => !(f in actual)),
  };
}

/** Compare an actual set against a baseline. */
export function diff(actual, baseline) {
  const a = new Set(actual);
  const b = new Set(baseline);
  return { added: actual.filter((x) => !b.has(x)), removed: baseline.filter((x) => !a.has(x)) };
}

/** Errors for `approvedBy` ids that name no brief. */
const unknownApprovals = (label, baseline) =>
  [...new Set(Object.values(baseline?.approvedBy ?? {}))]
    .filter((id) => !briefExists(id))
    .map((id) => `${label}: approvedBy names ${id}, but no brief ${id}-*.md exists in ${BRIEF_DIRS.join(" or ")}.`);

function main(argv) {
  const update = argv.includes("--update");
  const force = argv.includes("--force");
  const approve = argv.find((a) => a.startsWith("--approve="))?.slice("--approve=".length) ?? "";
  const errors = [];
  const warnings = [];

  if (update) {
    if (approve && !briefExists(approve)) {
      errors.push(`--approve=${approve}: no brief ${approve}-*.md in ${BRIEF_DIRS.join(" or ")}. Name the brief that asked for the change.`);
    }
    const writes = [];
    for (const inv of INVENTORIES) {
      const baseline = readBaseline(inv.file, isList);
      const actual = inv.extract();
      errors.push(...updateBlockers("inventory", inv.label, actual, baseline, { approve, force, gated: inv.severity === "error" }));
      if (baseline) for (const x of diff(actual, baseline.entries).removed) print(`dropped ${inv.label}: ${x}`);
      writes.push([inv.file, () => renderInventory(inv, approve), `${actual.length} entries`]);
    }
    for (const seal of SEALS) {
      const baseline = readBaseline(seal.file, isMap);
      const actual = seal.extract();
      errors.push(...updateBlockers("seal", seal.label, actual, baseline, { approve, force }));
      writes.push([seal.file, () => renderSeal(seal, approve), `${Object.keys(actual).length} entries`]);
    }
    // All or nothing: a refused update writes no baseline at all.
    if (errors.length) {
      for (const e of errors) print(`ERROR ${e}`);
      print("Nothing was written.");
      process.exit(1);
    }
    for (const [file, render, what] of writes) {
      writeFileSync(path.join(HERE, file), render());
      print(`wrote ${file} (${what})`);
    }
    process.exit(0);
  }

  for (const inv of INVENTORIES) {
    const baseline = readBaseline(inv.file, isList);
    if (!baseline) {
      errors.push(baselineProblem(inv, baseline));
      continue;
    }
    const { added, removed } = diff(inv.extract(), baseline.entries);
    const sink = inv.severity === "error" ? errors : warnings;
    for (const x of added)
      sink.push(
        `${inv.label}: \`${x}\` is not in the baseline. Rule: ${inv.rule} If approved, run \`${UPDATE} --approve=<brief-id>\` and say so in the change; otherwise remove it.`,
      );
    for (const x of removed)
      warnings.push(`${inv.label}: \`${x}\` is in the baseline but gone. Run \`${UPDATE}\` to drop it (no approval needed).`);
    errors.push(...unknownApprovals(inv.label, baseline));
  }
  for (const seal of SEALS) {
    // A missing seal baseline is an error, not an empty one: deleting it must not unseal every file.
    const baseline = readBaseline(seal.file, isMap);
    if (!baseline) {
      errors.push(baselineProblem(seal, baseline));
      continue;
    }
    const { edited, added, removed } = diffSeals(seal.extract(), baseline.entries);
    for (const x of edited)
      errors.push(`${seal.label}: \`${x}\` was edited after it was sealed. Rule: ${seal.rule} Revert the edit.`);
    for (const x of removed) errors.push(`${seal.label}: \`${x}\` is sealed but gone. Rule: ${seal.rule} Restore it.`);
    for (const x of added)
      warnings.push(`${seal.label}: \`${x}\` is not sealed yet. Once it is final: \`${UPDATE} --approve=<brief-id>\`.`);
    errors.push(...unknownApprovals(seal.label, baseline));
  }
  for (const invariant of INVARIANTS) errors.push(...invariant());
  for (const w of warnings) print(`WARN  ${w}`);
  for (const e of errors) print(`ERROR ${e}`);
  if (errors.length)
    print("Editing a baseline to make this check pass is forbidden unless the addition was approved — report it instead.");
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2));
}
