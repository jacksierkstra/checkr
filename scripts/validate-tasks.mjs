#!/usr/bin/env node
// Backlog brief validator. See docs/backlog/AGENTS.md for the conventions it enforces.
// harness-version: 3.6.0 (init-harness). Repo-specific values are in the CONFIG block below.
//
//   node scripts/validate-tasks.mjs                     report mode: list all problems, exit 0
//   node scripts/validate-tasks.mjs --strict --all      gate on every brief
//   node scripts/validate-tasks.mjs --strict <files..>  gate on the given briefs only
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { print, printErr } from "./lib/print.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---- CONFIG ---------------------------------------------------------------------------------
export const BACKLOG = "docs/backlog";
export const LEDGER = `${BACKLOG}/LEDGER.md`;
export const ID_RE = /^CK-\d+$/;
export const STATUSES = ["todo", "in_progress", "blocked", "done", "dropped"];
export const TERMINAL = ["done", "dropped"];
export const PRIORITIES = ["P1", "P2", "P3"];
// ---------------------------------------------------------------------------------------------

export const FIELDS = [
  "id",
  "title",
  "area",
  "priority",
  "status",
  "depends_on",
  "required_context",
  "optional_context",
  "estimate",
];
// Required, and in this order.
export const SECTIONS = [
  "Context",
  "Must Follow",
  "Do Not",
  "Deliver",
  "Acceptance Criteria",
  "Out of Scope",
  "Risks",
  "Dependencies",
  "Verification",
  "Decision/Outcome",
];

function parseValue(raw) {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]"))
    return v
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  return v.replace(/^["']|["']$/g, "");
}

/**
 * Parse a brief's frontmatter and `## ` sections. Headings inside ``` fences are body text, not
 * sections. Section bodies have HTML comments stripped. `order` lists section names as they appear.
 */
export function parseBrief(text) {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { frontmatter: null, sections: {}, order: [] };
  const frontmatter = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([a-z_]+):(.*)$/);
    if (kv) frontmatter[kv[1]] = parseValue(kv[2]);
  }
  const sections = {};
  const order = [];
  let current = null;
  let fenced = false;
  for (const line of m[2].split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const h = !fenced && line.match(/^## (.+?)\s*$/);
    if (h) {
      current = h[1];
      sections[current] = "";
      order.push(current);
    } else if (current) sections[current] += line + "\n";
  }
  for (const k of Object.keys(sections)) sections[k] = sections[k].replace(/<!--[\s\S]*?-->/g, "").trim();
  return { frontmatter, sections, order };
}

/** Parse the ledger's markdown table into { id: { status } }. Columns are found by header name. */
export function parseLedger(text) {
  const rows = {};
  let cols = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("|")) {
      cols = null;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());
    if (!cols) {
      const lower = cells.map((c) => c.toLowerCase());
      if (lower.includes("id") && lower.includes("status"))
        cols = { id: lower.indexOf("id"), status: lower.indexOf("status") };
      continue;
    }
    const id = cells[cols.id];
    if (id && ID_RE.test(id)) rows[id] = { status: cells[cols.status] };
  }
  return rows;
}

/**
 * Validate briefs. `briefs` is [{ file, text }] for every brief in the backlog; `scope` is the
 * set of files whose errors count (null = all); `exists` tells whether a repo path exists.
 * Returns a list of `file: message` strings.
 */
export function validate(briefs, ledgerText, scope = null, exists = () => true) {
  const errors = [];
  const inScope = (f) => scope === null || scope.has(f);
  const parsed = briefs.map((b) => ({ ...b, ...parseBrief(b.text) }));
  const ids = new Map();
  for (const b of parsed) {
    const id = b.frontmatter?.id;
    if (id) ids.set(id, [...(ids.get(id) ?? []), b.file]);
  }
  const ledger = ledgerText === null ? null : parseLedger(ledgerText);

  for (const b of parsed) {
    if (!inScope(b.file)) continue;
    const err = (msg) => errors.push(`${b.file}: ${msg}`);
    const fm = b.frontmatter;
    if (!fm) {
      err(`missing \`---\` frontmatter block (copy ${BACKLOG}/TEMPLATE.md)`);
      continue;
    }
    for (const f of FIELDS) if (!(f in fm)) err(`frontmatter field \`${f}\` missing`);
    if (fm.id && !ID_RE.test(fm.id)) err(`id \`${fm.id}\` does not match ${ID_RE}`);
    const base = path.posix.basename(b.file);
    if (fm.id && !base.startsWith(`${fm.id}-`) && base !== `${fm.id}.md`)
      err(`file name must start with the id \`${fm.id}-\``);
    if (fm.id && ids.get(fm.id).length > 1)
      err(
        `duplicate id ${fm.id} (also in ${ids
          .get(fm.id)
          .filter((f) => f !== b.file)
          .join(", ")})`,
      );
    if (fm.status && !STATUSES.includes(fm.status)) err(`status \`${fm.status}\` not one of ${STATUSES.join("/")}`);
    // Optional: a brief that changes what grades it (see the finish-backlog workflow's protectedPaths).
    if ("touches_harness" in fm && !["true", "false"].includes(fm.touches_harness))
      err(`touches_harness \`${fm.touches_harness}\` must be true or false`);
    if (fm.priority && !PRIORITIES.includes(fm.priority))
      err(`priority \`${fm.priority}\` not one of ${PRIORITIES.join("/")}`);
    for (const dep of Array.isArray(fm.depends_on) ? fm.depends_on : [])
      if (!ids.has(dep)) err(`depends_on \`${dep}\` is not a known brief id`);
    // Active briefs are read by the next implementer; terminal ones record what was true then.
    const contextPaths =
      fm.status && !TERMINAL.includes(fm.status)
        ? ["required_context", "optional_context"].flatMap((f) =>
            (Array.isArray(fm[f]) ? fm[f] : []).map((p) => [f, p]),
          )
        : [];
    for (const [f, p] of contextPaths) if (!exists(p)) err(`${f} \`${p}\` does not exist — fix the path`);

    for (const s of SECTIONS) if (!(s in b.sections)) err(`section \`## ${s}\` missing`);
    const present = b.order.filter((s) => SECTIONS.includes(s));
    const expected = SECTIONS.filter((s) => present.includes(s));
    if (present.join("|") !== expected.join("|")) err(`sections out of order — expected ${SECTIONS.join(", ")}`);
    if ("Acceptance Criteria" in b.sections && !/^\s*- /m.test(b.sections["Acceptance Criteria"]))
      err("`## Acceptance Criteria` needs at least one `- ` bullet");
    if (fm.status === "done") {
      if (!b.sections["Decision/Outcome"])
        err("status done requires a non-empty `## Decision/Outcome` — record what was decided/delivered");
      if (!b.sections["Verification"])
        err("status done requires a non-empty `## Verification` — record the commands that proved it");
    }
    const archived = b.file.startsWith(`${BACKLOG}/archive/`);
    const active = b.file.startsWith(`${BACKLOG}/active/`);
    if (TERMINAL.includes(fm.status) && !archived)
      err(`status ${fm.status} is terminal — move the brief to ${BACKLOG}/archive/`);
    if (fm.status && !TERMINAL.includes(fm.status) && !active)
      err(`status ${fm.status} is active — move the brief to ${BACKLOG}/active/`);

    if (ledger && fm.id) {
      const row = ledger[fm.id];
      if (!row) err(`no row for ${fm.id} in ${LEDGER}`);
      else if (row.status !== fm.status)
        err(`ledger says \`${row.status}\`, brief says \`${fm.status}\` — update both together`);
    }
  }
  if (ledger && scope === null)
    for (const id of Object.keys(ledger)) if (!ids.has(id)) errors.push(`${LEDGER}: row ${id} has no brief`);
  if (ledger === null) errors.push(`${LEDGER}: missing`);
  return errors;
}

/** `*.md` in `dir`. `named` keeps only files whose name starts with an id (the backlog root holds
 * the ledger and docs); in `active/` and `archive/` every file is a brief, so a misnamed one is
 * validated and reported instead of skipped. */
function listBriefs(dir, named) {
  if (!existsSync(path.join(ROOT, dir))) return [];
  return readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith(".md"))
    .filter((f) => (named ? ID_RE.test(f.match(/^[A-Za-z]+-\d+/)?.[0] ?? "") : !["TEMPLATE.md", "AGENTS.md"].includes(f)))
    .map((f) => `${dir}/${f}`);
}

function main(argv) {
  const usage = "usage: node scripts/validate-tasks.mjs [--strict] [--all | <files..>]";
  const unknown = argv.find((a) => a.startsWith("--") && !["--strict", "--all"].includes(a));
  if (unknown) {
    printErr(`validate-tasks: unknown flag ${unknown}. ${usage}`);
    process.exit(2);
  }
  const strict = argv.includes("--strict");
  const all = argv.includes("--all") || !strict;
  const files = argv.filter((a) => !a.startsWith("--")).map((f) => path.posix.normalize(f.replace(/\\/g, "/")));
  if (!all && files.length === 0) {
    printErr(`validate-tasks: --strict needs --all or brief files. ${usage}`);
    process.exit(2);
  }
  // Root too, so a brief left outside `active/` and `archive/` is reported, not missed.
  const briefFiles = [
    ...listBriefs(BACKLOG, true),
    ...listBriefs(`${BACKLOG}/active`, false),
    ...listBriefs(`${BACKLOG}/archive`, false),
  ];
  const briefs = briefFiles.map((file) => ({ file, text: readFileSync(path.join(ROOT, file), "utf8") }));
  const ledgerText = existsSync(path.join(ROOT, LEDGER)) ? readFileSync(path.join(ROOT, LEDGER), "utf8") : null;
  const errors = validate(briefs, ledgerText, all ? null : new Set(files), (p) => existsSync(path.join(ROOT, p)));
  // A scoped file that is not a brief would otherwise validate nothing and pass.
  if (!all) for (const f of files) if (!briefFiles.includes(f)) errors.push(`${f}: not a brief in ${BACKLOG} (or missing)`);
  for (const e of errors) print(e);
  print(`validate-tasks: ${errors.length} problem(s) in ${all ? briefs.length : files.length} brief(s)`);
  process.exit(strict && errors.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2));
}
