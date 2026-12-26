#!/usr/bin/env node
// Lint disable directives must name their rule(s) and give a reason:
//   // oxlint-disable-next-line no-console -- CLI output is the product here
// harness-version: 3.3.0 (init-harness). Install only in a repo that uses oxlint or ESLint.
// Linters have no native rule for the reason; `--report-unused-disable-directives` covers stale ones.
// A disable of a GUARDED rule also needs a file + rule entry in `disableAllowlist` of
// scripts/guardrails/config.json; an entry with no disable left fails as stale. Its reason must
// also cite a brief (BRIEF_RE): the one that removes the exception, or the one that accepted it.
//
//   node scripts/lint-directives.mjs     scan SCOPE
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { print } from "./lib/print.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---- CONFIG ---------------------------------------------------------------------------------
const SCOPE = ["src", "scripts"];
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const SKIP = [/(^|\/)fixtures\//, /(^|\/)__fixtures__\//];
/** Rules whose disable needs an allowlist entry, e.g. /^jsx-a11y\//, size/complexity caps. */
const GUARDED = [/^(?:eslint\/)?(?:complexity|max-lines|max-lines-per-function|max-params)$/];
const BRIEF_RE = /CK-\d+/;
// ---------------------------------------------------------------------------------------------

// Line or block directive comments, eslint- or oxlint- prefix, optional -line / -next-line suffix.
const DIRECTIVE = new RegExp(
  String.raw`(?:\/\/|\/\*)\s*(?:eslint|oxlint)-disable(?:-next-line|-line)?(?![\w-])([^\n]*)`,
  "g",
);

/** The directives in one file's text, as `{ line, rules, reason }`. */
function directives(text) {
  return [...text.matchAll(DIRECTIVE)].map((m) => {
    const body = m[1].replace(/\*\/.*$/, "").trim();
    const [rules = "", ...reason] = body.split(/\s--\s|\s--$|^--\s?/);
    return {
      line: text.slice(0, m.index).split("\n").length,
      rules: rules
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean),
      reason: reason.join(" -- ").trim(),
    };
  });
}

/** Problems for one file's text, as `line: message` strings. */
export function directiveProblems(text) {
  const problems = [];
  for (const { line, rules, reason } of directives(text)) {
    if (!rules.length) problems.push(`${line}: disable directive must name the rule(s) it disables`);
    if (!reason) problems.push(`${line}: disable directive must give a reason after \` -- \``);
    else if (rules.some((r) => GUARDED.some((re) => re.test(r))) && !BRIEF_RE.test(reason))
      problems.push(`${line}: a disable of a guarded rule must cite the brief (${BRIEF_RE.source}) that removes or accepted it`);
  }
  return problems;
}

/**
 * Allowlist problems, given `texts` (file → text) and `allowlist` (`[{ file, rule, reason }]`):
 * a guarded disable without an entry, a malformed or wildcard entry, and a stale entry.
 */
export function allowlistProblems(texts, allowlist) {
  const problems = [];
  const used = new Set();
  for (const [file, text] of Object.entries(texts))
    for (const { line, rules } of directives(text))
      for (const rule of rules.filter((r) => GUARDED.some((re) => re.test(r)))) {
        used.add(`${file} ${rule}`);
        if (!allowlist.some((e) => e.file === file && e.rule === rule))
          problems.push(
            `${file}:${line}: disabling ${rule} needs a disableAllowlist entry in scripts/guardrails/config.json`,
          );
      }
  for (const e of allowlist) {
    const where = `scripts/guardrails/config.json disableAllowlist ${e.file} ${e.rule}`;
    if (!e.file || !e.rule || !e.reason?.trim()) problems.push(`${where}: an entry needs file, rule and reason`);
    else if (/[*?]|\/$/.test(e.file)) problems.push(`${where}: name one file, not a wildcard or directory`);
    else if (!used.has(`${e.file} ${e.rule}`)) problems.push(`${where}: stale entry, no such disable left`);
  }
  return problems;
}

function* walk(dir) {
  if (!existsSync(path.join(ROOT, dir))) return;
  for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) yield* walk(rel);
    else if (CODE.test(e.name) && !SKIP.some((re) => re.test(rel))) yield rel;
  }
}

function main() {
  const errors = [];
  const texts = {};
  for (const dir of SCOPE)
    for (const file of walk(dir)) {
      texts[file] = readFileSync(path.join(ROOT, file), "utf8");
      for (const p of directiveProblems(texts[file])) errors.push(`${file}:${p}`);
    }
  const config = JSON.parse(readFileSync(path.join(ROOT, "scripts/guardrails/config.json"), "utf8"));
  errors.push(...allowlistProblems(texts, config.disableAllowlist ?? []));
  for (const e of errors) print(e);
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
