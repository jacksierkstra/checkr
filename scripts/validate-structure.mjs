#!/usr/bin/env node
// Doc-rot linter: every repo path a canonical doc names in backticks, every relative markdown link
// it makes, and every command it names (`node <file>`, `npm run <script>`, `make <target>`,
// `just <recipe>`) must exist, so a move or rename fails every doc that still points at the old name.
// Each AGENTS.md must also stay within LINE_BUDGET: it loads in every session.
//
// harness-version: 3.7.1 (init-harness). Repo-specific values are in the CONFIG block below.
//
// Scanned: root *.md, docs/**/*.md and nested AGENTS.md under AGENT_DOC_ROOTS. Not scanned:
// backlog briefs and the archive (they record what was true when written), docs/DRAFTS.md
// (owner's free-form notes), the brief template. Gitignored paths are local-only and may be
// missing in a clone, so they aren't checked.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { print } from "./lib/print.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---- CONFIG ---------------------------------------------------------------------------------
/** A backticked token starting with one of these is checked as a repo path. Use real top-level dirs. */
const PATH_ROOTS = ["src/", "scripts/", "docs/", ".claude/", ".github/"];
/** Folders searched for nested agent docs (`AGENTS.md`). */
const AGENT_DOC_ROOTS = ["src"];
/** Docs never scanned. */
const SKIP = [
  /^docs\/backlog\/archive\//,
  /^docs\/backlog\/legacy\//,
  // Accepted ADRs record a past decision, and proposed ones name files that do not exist yet.
  /^docs\/adr\/ADR-\d+/,
  /^docs\/backlog\/(active\/)?[A-Z]+-\d+/,
  /^docs\/backlog\/TEMPLATE\.md$/,
  /^docs\/DRAFTS\.md$/,
];
/**
 * Most lines an AGENTS.md may have; lines inside a `<!-- BEGIN:x -->` … `<!-- END:x -->` block
 * (generated or tool-managed) do not count. Raise only with a stated reason, after moving what only
 * some tasks need into a nested doc.
 */
const LINE_BUDGET = { root: 150, nested: 80 };
/** Commands (the whole command as written) matching one of these are not checked: docs quoting another project. */
const IGNORE_COMMANDS = [];
// ---------------------------------------------------------------------------------------------

/** Extract repo-relative paths named in backticks. Globs and placeholders are ignored. */
export function namedPaths(text) {
  const out = new Set();
  for (const m of text.matchAll(/`([^`\s]+)`/g)) {
    const p = m[1].replace(/:\d+(:\d+)?$/, "");
    if (!PATH_ROOTS.some((r) => p.startsWith(r))) continue;
    if (/[*{}<>]/.test(p)) continue;
    out.add(p);
  }
  return [...out];
}

/** Repo-relative targets of relative markdown links in `doc`. URLs and pure anchors are ignored. */
export function linkedPaths(text, doc) {
  const out = new Set();
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split("#")[0];
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    out.add(path.posix.normalize(path.posix.join(path.posix.dirname(doc), target)));
  }
  return [...out];
}

/**
 * Those of `paths` (repo-relative) that git ignores. A missing path has no type, so a directory-only
 * pattern (`/config/local/`) can't match `config/local`; each path is also asked as `<path>/`.
 */
export function ignoredPaths(paths) {
  if (paths.length === 0) return new Set();
  const queries = paths.flatMap((p) => (p.endsWith("/") ? [p] : [p, `${p}/`]));
  const r = spawnSync("git", ["check-ignore", "--stdin", "-z"], {
    cwd: ROOT,
    input: queries.join("\0"),
    encoding: "utf8",
  });
  // Exit 1 means none is ignored.
  if (r.status !== 0 && r.status !== 1) throw new Error(`git check-ignore failed: ${r.stderr}`);
  const hits = new Set(r.stdout.split("\0").filter(Boolean));
  return new Set(paths.filter((p) => hits.has(p) || hits.has(`${p}/`)));
}

/** Lines of an AGENTS.md that count against LINE_BUDGET: BEGIN/END blocks excluded, unless never closed. */
export function budgetLines(text) {
  let counted = 0;
  let inBlock = 0;
  let open = null;
  for (const line of text.replace(/\r?\n$/, "").split(/\r?\n/)) {
    if (open) {
      if (line.includes(`<!-- END:${open} -->`)) open = null;
      else inBlock++;
      continue;
    }
    const m = line.match(/<!-- BEGIN:([\w.-]+) -->/);
    if (m) open = m[1];
    else counted++;
  }
  return open ? counted + inBlock + 1 : counted;
}

/** Text a doc presents as commands: inline code spans and the lines of fenced code blocks. */
function commandLines(text) {
  const out = [];
  let fence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (fence) out.push(line);
    else for (const m of line.matchAll(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g)) out.push(m[2]);
  }
  return out;
}

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const TOOLS = new Set(["node", "make", "just", ...PACKAGE_MANAGERS]);
const PLACEHOLDER = /[<>{}*$]/;
const unquote = (s) => s.replace(/^["']|["']$/g, "");

/** `line` without a trailing shell comment or line continuation; a `#` inside quotes is kept. */
const stripShell = (line) => line.replace(/("[^"]*"|'[^']*')|(^|\s)#.*$/g, (_, quoted) => quoted ?? "").replace(/\\\s*$/, "");
/** Shell words of `s`: whitespace inside quotes does not split a word (`TARGET="yaml lint"` is one). */
const words = (s) => s.match(/(?:"[^"]*"|'[^']*'|\S)+/g) ?? [];

/** Value of `flag` in `tokens` (`--flag v` or `--flag=v`), or undefined. */
function flagValue(tokens, flags) {
  for (let i = 0; i < tokens.length; i++) {
    for (const f of flags) {
      if (tokens[i] === f) return tokens[i + 1];
      if (tokens[i].startsWith(`${f}=`)) return tokens[i].slice(f.length + 1);
    }
  }
  return undefined;
}

/** One command from its tokens, or null when it is not one this linter checks. */
function parseCommand(tokens, dir, raw) {
  const [tool, ...rest] = tokens;
  const cmd = (name, at = dir) => (!name || name.startsWith("-") || PLACEHOLDER.test(name) ? null : { tool, name, dir: at, raw });
  if (tool === "node") {
    if (rest.some((t) => ["-e", "-p", "--eval", "--print"].includes(t))) return null;
    const file = rest.find((t) => !t.startsWith("-"));
    return file && /[/\\]|\.[cm]?[jt]s$/.test(file) ? cmd(file) : null;
  }
  if (PACKAGE_MANAGERS.has(tool)) {
    if (rest.some((t) => /^(-w|-F|--workspace|--filter|workspace|workspaces)(=|$)/.test(t))) return null;
    const run = rest.findIndex((t) => t === "run" || t === "run-script");
    if (run === -1) return null;
    const at = flagValue(rest, ["--prefix", "-C", "--cwd", "--dir"]);
    return cmd(rest[run + 1], at === undefined ? dir : path.posix.join(dir ?? ".", at));
  }
  if (tool === "make" || tool === "just") {
    // A custom makefile or justfile path is not followed.
    if (rest.some((t) => ["-f", "--file", "--makefile", "--justfile"].some((f) => t === f || t.startsWith(`${f}=`)))) return null;
    const at = flagValue(rest, tool === "make" ? ["-C", "--directory"] : ["-d", "--working-directory"]);
    const valued = tool === "make" ? ["-C", "--directory", "-f", "--file", "--makefile"] : ["-d", "--working-directory", "-f", "--justfile"];
    const names = [];
    for (let i = 0; i < rest.length; i++) {
      if (valued.includes(rest[i])) i++;
      else if (!rest[i].startsWith("-") && !rest[i].includes("=")) names.push(rest[i]);
    }
    const where = at === undefined ? dir : path.posix.join(dir ?? ".", at);
    // A just recipe takes the following words as its arguments; make treats each as a target.
    return (tool === "just" ? names.slice(0, 1) : names).map((n) => cmd(n, where)).filter(Boolean);
  }
  return null;
}

/**
 * Commands a doc names that this linter can check, as `{ tool, name, dir, raw }`. `dir` is the
 * directory the command runs in when the doc says so (`cd x &&`, `--prefix x`, `-C x`), else null.
 */
export function namedCommands(text) {
  const out = [];
  for (const line of commandLines(text).map(stripShell)) {
    let dir = null;
    for (const part of line.split(/&&|\|\||;|\|/)) {
      const raw = part.trim().replace(/^\$\s+/, "");
      let tokens = words(raw).map(unquote);
      if (tokens[0] === "cd" && tokens[1] && !PLACEHOLDER.test(tokens[1])) {
        dir = path.posix.join(dir ?? ".", tokens[1]);
        continue;
      }
      while (tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[0])) tokens.shift();
      if (!TOOLS.has(tokens[0]) && tokens.includes("--")) tokens = tokens.slice(tokens.indexOf("--") + 1);
      if (!TOOLS.has(tokens[0])) continue;
      const found = parseCommand(tokens, dir, raw);
      if (found) out.push(...[found].flat());
    }
  }
  return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const readIf = (abs) => (existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs, "utf8") : null);

/** Whether `cmd` exists in repo-relative directory `dir` (under `root`). */
function existsIn(cmd, dir, root) {
  const abs = (f) => path.join(root, dir, f);
  if (cmd.tool === "node") return existsSync(abs(cmd.name));
  if (PACKAGE_MANAGERS.has(cmd.tool)) {
    const pkg = readIf(abs("package.json"));
    if (pkg === null) return false;
    try {
      return Object.hasOwn(JSON.parse(pkg).scripts ?? {}, cmd.name);
    } catch {
      return false;
    }
  }
  const name = escapeRe(cmd.name);
  if (cmd.tool === "make") {
    const re = new RegExp(`^(?:[^:#=\\s]+\\s+)*${name}(?:\\s+[^:#=\\s]+)*\\s*::?(?!=)`, "m");
    return ["GNUmakefile", "makefile", "Makefile"].some((f) => re.test(readIf(abs(f)) ?? ""));
  }
  const re = new RegExp(`^(?:@?${name}(?:\\s[^:=]*)?:(?!=)|alias\\s+${name}\\s*:=)`, "m");
  return ["justfile", "Justfile", ".justfile"].some((f) => re.test(readIf(abs(f)) ?? ""));
}

const MISSING = { node: "file", make: "Makefile target", just: "justfile recipe" };

/**
 * The error for a command `doc` names that does not exist, or null. A command without a stated
 * directory may run from the doc's own directory or any ancestor up to the repo root.
 */
export function commandProblem(cmd, doc, root = ROOT) {
  if (IGNORE_COMMANDS.some((re) => re.test(cmd.raw))) return null;
  const docDir = path.posix.dirname(doc);
  const dirs = [];
  if (cmd.dir !== null) dirs.push(path.posix.normalize(cmd.dir), path.posix.normalize(path.posix.join(docDir, cmd.dir)));
  else for (let d = docDir; ; d = path.posix.dirname(d)) {
    dirs.push(d);
    if (d === ".") break;
  }
  if (dirs.some((d) => !d.startsWith("..") && existsIn(cmd, d, root))) return null;
  const what = MISSING[cmd.tool] ?? "package.json script";
  return `${doc}: names \`${cmd.raw}\`, but there is no ${what} \`${cmd.name}\` — fix the command or the doc`;
}

/** The error for an AGENTS.md over LINE_BUDGET, or null. */
export function budgetProblem(doc, text) {
  if (path.posix.basename(doc) !== "AGENTS.md") return null;
  const budget = doc === "AGENTS.md" ? LINE_BUDGET.root : LINE_BUDGET.nested;
  const n = budgetLines(text);
  return n > budget
    ? `${doc}: ${n} lines, budget ${budget} — it loads in every session; move what only some tasks need into a nested doc, or raise LINE_BUDGET with a stated reason`
    : null;
}

/** Repo-relative docs the linter scans. */
export function docs() {
  const files = readdirSync(ROOT).filter((f) => f.endsWith(".md"));
  const walk = (dir, keep) => {
    if (!existsSync(path.join(ROOT, dir))) return;
    for (const f of readdirSync(path.join(ROOT, dir))) {
      const rel = `${dir}/${f}`;
      if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel, keep);
      else if (keep(f)) files.push(rel);
    }
  };
  walk("docs", (f) => f.endsWith(".md"));
  for (const dir of AGENT_DOC_ROOTS) walk(dir, (f) => f === "AGENTS.md");
  return files.filter((f) => !SKIP.some((re) => re.test(f)));
}

function main() {
  const missing = [];
  for (const doc of docs()) {
    const text = readFileSync(path.join(ROOT, doc), "utf8");
    for (const p of namedPaths(text))
      if (!existsSync(path.join(ROOT, p)))
        missing.push({ p, error: `${doc}: names \`${p}\`, which does not exist — fix the path or the doc` });
    for (const p of linkedPaths(text, doc))
      if (!existsSync(path.join(ROOT, p)))
        missing.push({ p, error: `${doc}: links to ${p}, which does not exist — fix the link or the doc` });
  }
  const ignored = ignoredPaths([...new Set(missing.map((m) => m.p))]);
  const errors = missing.filter((m) => !ignored.has(m.p)).map((m) => m.error);
  for (const doc of docs()) {
    const text = readFileSync(path.join(ROOT, doc), "utf8");
    const over = budgetProblem(doc, text);
    if (over) errors.push(over);
    for (const cmd of namedCommands(text)) {
      const problem = commandProblem(cmd, doc);
      if (problem) errors.push(problem);
    }
  }
  for (const e of errors) print(e);
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
