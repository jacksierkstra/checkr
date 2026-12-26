#!/usr/bin/env node
// agent-check — single verification entrypoint for agents.
// harness-version: 3.4.0 (init-harness). This file is the generic engine: copy it verbatim and
// put every repo-specific value in agent-check.config.mjs, so the engine can be upgraded by
// replacing this file.
//
//   node scripts/agent-check.mjs <target...> [--dry-run] [--require-scope] [--verbose]
//   node scripts/agent-check.mjs --print-rules   prints the AGENTS.md `auto` rule table from RULES
//
// No target means `full`. Each check prints exactly `NAME_PASS (Ns)` or `NAME_FAIL (Ns)`.
// Passing output is suppressed; the first failure prints evidence and exits non-zero.
// `rules-table` is built in and always on: it fails when the table between the rule-table markers in
// AGENTS.md differs from what --print-rules prints.
//
// Env:
//   AGENT_CHECK_SCOPE_EXCLUDE  comma list of paths (or `dir/` prefixes) `auto` ignores.
//   AGENT_CHECK_ARTIFACT_DIR   where failure evidence goes (default: OS temp dir).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { ALWAYS_ON as CONFIG_ALWAYS_ON, BRIEFS, CHECKS, EXPLICIT, FULL, RULES } from "./agent-check.config.mjs";
import { print, printErr } from "./lib/print.mjs";

export { CHECKS, EXPLICIT, FULL, RULES };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWin = process.platform === "win32";
// Package-manager launchers are .cmd files on Windows and need a shell to start.
const NEEDS_SHELL = /^(npm|npx|pnpm|yarn|mvnw|gradlew)$/;
const RULES_TABLE = "rules-table";
export const ORDER = [RULES_TABLE, ...Object.keys(CHECKS)];
export const ALWAYS_ON = [RULES_TABLE, ...CONFIG_ALWAYS_ON];
const BEGIN = "<!-- BEGIN:agent-check-rules -->";
const END = "<!-- END:agent-check-rules -->";

// Failure evidence goes OUTSIDE the working tree on purpose: an untracked artifact directory
// inside the repo would fail the finish-backlog staging audit of whatever task runs next.
const ARTIFACT_ROOT =
  process.env.AGENT_CHECK_ARTIFACT_DIR || path.join(os.tmpdir(), `${path.basename(ROOT)}-agent-check`);

/** First matching rule for a path, or undefined (unmapped). */
export function ruleFor(p) {
  return RULES.find((r) => r.re.test(p));
}

export function targetsForPath(p) {
  const rule = ruleFor(p);
  return rule ? rule.targets : FULL;
}

/** Map changed paths to an ordered target list. Unmapped or FULL paths select every check. */
export function selectTargets(paths) {
  const selected = new Set(ALWAYS_ON);
  for (const p of paths) {
    const t = targetsForPath(p);
    if (t === FULL) return [...ORDER];
    t.forEach((x) => selected.add(x));
  }
  return ORDER.filter((x) => selected.has(x));
}

const cell = (s) => s.split("|").join("\\|");
const runsCell = (t) => (t === FULL ? "everything" : t.length === 0 ? "always-on only" : t.map((x) => `\`${x}\``).join(", "));

/** The Markdown `auto` rule table, one row per RULES entry. */
export function rulesTable(rules = RULES) {
  const rows = rules.map((r) => `| \`${cell(r.re.source)}\` | ${runsCell(r.targets)} | ${cell(r.why)} |`);
  return ["| Paths | Runs | Why |", "| --- | --- | --- |", ...rows].join("\n");
}

/** Table rows as cell arrays: split on unescaped `|`, whitespace collapsed. */
const tableRows = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|"))
    .map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.replace(/\s+/g, " ").trim()));

/** Every way `agentsText` (AGENTS.md, or null when missing) disagrees with RULES; empty when it agrees. */
export function rulesTableProblems(agentsText, rules = RULES) {
  const fix = `Put the output of \`node scripts/agent-check.mjs --print-rules\` between ${BEGIN} and ${END} in AGENTS.md.`;
  const problems = rules.filter((r) => !String(r.why ?? "").trim()).map((r) => `RULES row /${r.re.source}/ has an empty \`why\`.`);
  if (agentsText === null) return [...problems, `AGENTS.md is missing. ${fix}`];
  const start = agentsText.indexOf(BEGIN);
  const end = agentsText.indexOf(END, start);
  if (start < 0 || end < 0) return [...problems, `AGENTS.md has no ${BEGIN} ... ${END} pair. ${fix}`];
  const want = tableRows(rulesTable(rules));
  const have = tableRows(agentsText.slice(start + BEGIN.length, end));
  for (let i = 0; i < Math.max(want.length, have.length); i++) {
    const [w, h] = [want[i], have[i]];
    if (JSON.stringify(w) === JSON.stringify(h)) continue;
    const name = i < 2 ? "header" : w ? `rule "${w[2]}"` : `extra row ${i - 1}`;
    problems.push(`AGENTS.md rule table, ${name}: expected ${w ? `| ${w.join(" | ")} |` : "no row"}, found ${h ? `| ${h.join(" | ")} |` : "no row"}.`);
  }
  if (problems.length) problems.push(fix);
  return problems;
}

function checkRulesTable() {
  const file = path.join(ROOT, "AGENTS.md");
  return rulesTableProblems(existsSync(file) ? readFileSync(file, "utf8") : null).join("\n");
}

/** Parse `git status --porcelain -z --no-renames` output into paths. */
export function parsePorcelain(out) {
  return out
    .split("\0")
    .filter((e) => e.length > 3)
    .map((e) => e.slice(3));
}

/** Drop paths named in a comma list; entries ending in `/` drop a whole tree. */
export function applyScopeExclusions(paths, spec) {
  const entries = String(spec ?? "")
    .split(",")
    .map((p) => p.trim().split("\\").join("/"))
    .filter(Boolean);
  const exact = new Set(entries.filter((p) => !p.endsWith("/")));
  const prefixes = entries.filter((p) => p.endsWith("/"));
  return paths.filter((p) => !exact.has(p) && !prefixes.some((pre) => p.startsWith(pre)));
}

/** Briefs to validate strictly: the changed ones when only briefs changed, else all. */
export function taskArgsFor(paths) {
  if (!BRIEFS) return ["--all"];
  const backlog = paths.filter((p) => p.startsWith(BRIEFS.dir));
  const briefOnly = backlog.every((p) => BRIEFS.file.test(p) && existsSync(path.join(ROOT, p)));
  return briefOnly && backlog.length > 0 ? backlog : ["--all"];
}

/** Environment or usage error: exit 2. Once targets are printed, pass the check's `marker` so stdout
 * still carries `NAME_FAIL` and `AGENT_CHECK_FAIL` for a caller that greps markers. */
function fail(msg, marker, start = Date.now()) {
  if (marker) print(`${marker}_FAIL (${Math.round((Date.now() - start) / 1000)}s)`);
  printErr(`agent-check: ${msg}`);
  if (marker) print("AGENT_CHECK_FAIL");
  process.exit(2);
}

function changedPaths() {
  const r = spawnSync("git", ["status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (r.error) fail("`git` not found on PATH. Install Git and make sure `git` is on PATH.");
  if (r.status !== 0) fail(`git status failed: ${r.stderr.trim()}`);
  return applyScopeExclusions(parsePorcelain(r.stdout), process.env.AGENT_CHECK_SCOPE_EXCLUDE);
}

// `needs` entries: "node_modules", or { cmd, args, fix } — a tool that must start and exit 0.
function checkEnv(needs, marker) {
  for (const n of needs ?? []) {
    if (n === "node_modules") {
      if (!existsSync(path.join(ROOT, "node_modules", ".bin")))
        fail("node_modules is missing. Install dependencies in the repo root first (e.g. `npm ci`).", marker);
      continue;
    }
    const tool = typeof n === "string" ? { cmd: n, args: ["--version"] } : n;
    const r = spawnSync(tool.cmd, tool.args ?? ["--version"], {
      cwd: ROOT,
      shell: isWin && NEEDS_SHELL.test(tool.cmd),
      encoding: "utf8",
    });
    if (r.error || r.status !== 0)
      fail(tool.fix ?? `\`${tool.cmd}\` not found or not working. Install it and make sure it is on PATH.`, marker);
  }
}

function captureFailure(marker, output) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(ARTIFACT_ROOT, `${stamp}-${marker}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "output.log"), output);
    print(`${marker}_ARTIFACTS: ${dir}`);
  } catch (err) {
    print(`${marker}_ARTIFACTS_UNAVAILABLE: ${err.message}`);
  }
}

function run(name, ctx, verbose) {
  const check = CHECKS[name] ?? EXPLICIT[name] ?? { cmds: () => [] };
  const marker = name.toUpperCase().replace(/-/g, "_");
  checkEnv(check.needs, marker);
  const start = Date.now();
  let output = name === RULES_TABLE ? checkRulesTable() : "";
  let ok = !output;
  if (verbose && output) printErr(output);
  for (const [cmd, args, opts] of check.cmds(ctx)) {
    const r = spawnSync(cmd, args, {
      cwd: ROOT,
      encoding: "utf8",
      shell: isWin && NEEDS_SHELL.test(cmd),
      stdio: verbose ? "inherit" : "pipe",
      maxBuffer: 64 * 1024 * 1024,
      ...opts,
    });
    if (r.error) fail(`could not start \`${cmd}\`: ${r.error.message}`, marker, start);
    output += (r.stdout ?? "") + (r.stderr ?? "");
    if (r.status !== 0) {
      ok = false;
      break;
    }
  }
  const secs = Math.round((Date.now() - start) / 1000);
  print(`${marker}_${ok ? "PASS" : "FAIL"} (${secs}s)`);
  if (!ok && !verbose) {
    captureFailure(marker, output);
    const tail = output.trimEnd().split(/\r?\n/).slice(-40).join("\n");
    if (tail) print(tail);
    print(`rerun with output: node scripts/agent-check.mjs ${name} --verbose`);
  }
  return ok;
}

function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const names = argv.filter((a) => !a.startsWith("--"));
  if (names.length === 0) names.push("full");
  const known = ["auto", "full", ...ORDER, ...Object.keys(EXPLICIT)];
  const usage = `usage: node scripts/agent-check.mjs <${known.join("|")}...> [--dry-run] [--require-scope] [--verbose] | --print-rules`;
  if (names.some((n) => !known.includes(n))) fail(usage);
  const unknownFlag = [...flags].find((f) => !["--dry-run", "--require-scope", "--verbose", "--print-rules"].includes(f));
  if (unknownFlag) fail(`unknown flag ${unknownFlag}. ${usage}`);
  if (flags.has("--print-rules")) {
    print(rulesTable());
    process.exit(0);
  }

  const ctx = { taskArgs: ["--all"] };
  let targets = new Set();
  for (const n of names) {
    if (n === "full") ORDER.forEach((t) => targets.add(t));
    else if (n === "auto") {
      const paths = changedPaths();
      if (paths.length === 0 && flags.has("--require-scope")) {
        print("AGENT_CHECK_TARGETS: (none)");
        print("AGENT_CHECK_FAIL: --require-scope given but there are no uncommitted changes");
        process.exit(1);
      }
      print(`AGENT_CHECK_SCOPE: ${paths.length} changed path(s)`);
      if (flags.has("--dry-run"))
        for (const p of paths) {
          const rule = ruleFor(p);
          print(`  ${p} -> ${rule ? rule.why : "unmapped (escalates to full)"}`);
        }
      selectTargets(paths).forEach((t) => targets.add(t));
      if (!names.includes("full")) ctx.taskArgs = taskArgsFor(paths);
    } else targets.add(n);
  }
  targets = [...ORDER, ...Object.keys(EXPLICIT)].filter((t) => targets.has(t));
  // Never empty: `rules-table` is always on, so even a core install runs a check.
  print(`AGENT_CHECK_TARGETS: ${targets.join(" ")}`);
  if (flags.has("--dry-run")) process.exit(0);

  for (const t of targets) {
    if (!run(t, ctx, flags.has("--verbose"))) {
      print("AGENT_CHECK_FAIL");
      process.exit(1);
    }
  }
  print("AGENT_CHECK_PASS");
  process.exit(0);
}

// realpath: Node runs a symlinked script from its real path, so compare against that.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2));
}
