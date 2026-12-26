#!/usr/bin/env node
// Maintainability ratchet. Runs the analysers listed in scripts/maintainability/config.json,
// normalises their findings, and compares them with baseline.json beside this script.
// maintainability-version: 1.1.1 (maintainability skill). Copy verbatim; repo values live in
// config.json.
//
//   node scripts/maintainability/ratchet.mjs           fail on any finding not in the baseline, or a baseline entry now fixed
//   node scripts/maintainability/ratchet.mjs --shrink  drop fixed entries from the baseline (safe: it can only remove)
//   node scripts/maintainability/ratchet.mjs --report  print counts per signal and rule; never fails
//   node scripts/maintainability/ratchet.mjs --init    write the baseline from scratch (install, or owner-approved only)
//
// The baseline only shrinks. Growing it to make this check pass is forbidden unless the owner
// approved the exception — report the finding instead.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const BASELINE = path.join(HERE, "baseline.json");
const SELF = "node scripts/maintainability/ratchet.mjs";

// ---- normalisation: pure, so tests drive it off fixtures ------------------------------------

/** Repo-relative, forward slashes, no leading ./ — the same file always yields the same key. */
export function relFile(file, root = ROOT) {
  let f = String(file ?? "").replace(/^file:\/\//, ""); // file:///home/x → /home/x
  f = decodeURIComponent(f).replace(/\\/g, "/").replace(/^\/([A-Za-z]:\/)/, "$1"); // /C:/x → C:/x
  const r = root.replace(/\\/g, "/");
  if (f.toLowerCase().startsWith(r.toLowerCase() + "/")) f = f.slice(r.length + 1);
  return f.replace(/^\.\//, "");
}

/** Messages carry measurements ("complexity of 17"); a key must survive the number changing. */
export const stableText = (s) => String(s ?? "").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

/** A finding's identity. No line numbers: an edit above a violation must not make it "new". */
export const keyOf = (signal, f) => `${signal} | ${f.rule} | ${f.file} | ${f.id}`;

/** Findings → { key: count }. Counts, because one file can hold two identical violations. */
export function tally(signal, findings) {
  const out = {};
  for (const f of findings) {
    const k = keyOf(signal, f);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** Compare actual counts with the baseline. `added`: over baseline. `fixed`: under baseline. */
export function compare(actual, baseline) {
  const added = [];
  const fixed = [];
  for (const [k, n] of Object.entries(actual)) if (n > (baseline[k] ?? 0)) added.push({ key: k, over: n - (baseline[k] ?? 0) });
  for (const [k, n] of Object.entries(baseline)) if ((actual[k] ?? 0) < n) fixed.push({ key: k, under: n - (actual[k] ?? 0) });
  return { added, fixed };
}

/** min(baseline, actual) per key — the only rewrite that can never admit a new finding. */
export function shrink(actual, baseline) {
  const out = {};
  for (const [k, n] of Object.entries(baseline)) {
    const m = Math.min(n, actual[k] ?? 0);
    if (m > 0) out[k] = m;
  }
  return out;
}

// ---- parsers: tool output → [{ rule, file, id }] --------------------------------------------

const keep = (rules) => (rule) => !rules?.length || rules.some((r) => rule === r || rule.startsWith(r));

export const PARSERS = {
  /** `eslint --format json`. `id` is the message with numbers masked. */
  "eslint-json": (text, opt = {}) =>
    JSON.parse(text).flatMap((file) =>
      (file.messages ?? [])
        .filter((m) => m.ruleId && keep(opt.rules)(m.ruleId))
        .map((m) => ({ rule: m.ruleId, file: relFile(file.filePath), id: stableText(m.message) })),
    ),

  /** SARIF 2.1 — Roslyn analyzers, PMD, SpotBugs, ruff, Semgrep and most others can emit it. */
  sarif: (text, opt = {}) =>
    (JSON.parse(text).runs ?? []).flatMap((run) =>
      (run.results ?? [])
        .filter((r) => r.ruleId && keep(opt.rules)(r.ruleId))
        .map((r) => ({
          rule: r.ruleId,
          file: relFile(r.locations?.[0]?.physicalLocation?.artifactLocation?.uri ?? "?"),
          id: stableText(r.message?.text),
        })),
    ),

  /** `knip --reporter json`. Every issue category becomes rule `knip/<category>`, id = symbol name. */
  "knip-json": (text, opt = {}) => {
    const data = JSON.parse(text);
    const out = (data.files ?? []).map((f) => ({ rule: "knip/files", file: relFile(f), id: "unused file" }));
    const names = (v) =>
      Array.isArray(v)
        ? v.flatMap((x) => (typeof x === "string" ? [x] : x?.name ? [x.name] : []))
        : v && typeof v === "object"
          ? Object.entries(v).flatMap(([outer, inner]) => names(inner).map((n) => `${outer}.${n}`))
          : [];
    for (const issue of data.issues ?? []) {
      for (const [cat, v] of Object.entries(issue)) {
        if (cat === "file" || cat === "owners") continue;
        if (cat === "files") {
          if (v === true || (Array.isArray(v) && v.length)) out.push({ rule: "knip/files", file: relFile(issue.file), id: "unused file" });
          continue;
        }
        for (const n of names(v)) out.push({ rule: `knip/${cat}`, file: relFile(issue.file), id: n });
      }
    }
    return out.filter((f) => keep(opt.rules)(f.rule));
  },

  /**
   * jscpd JSON report. One finding per clone pair (`id` = the other file), plus
   * `jscpd/percentage` when total duplication exceeds `maxPercentage`.
   */
  "jscpd-json": (text, opt = {}) => {
    const data = JSON.parse(text);
    const out = (data.duplicates ?? []).map((d) => {
      const [a, b] = [relFile(d.firstFile?.name), relFile(d.secondFile?.name)].sort();
      return { rule: "jscpd/clone", file: a, id: b };
    });
    const pct = data.statistics?.total?.percentage;
    if (opt.maxPercentage != null && typeof pct === "number" && pct > opt.maxPercentage)
      out.push({ rule: "jscpd/percentage", file: ".", id: `over ${opt.maxPercentage}%` });
    return out;
  },

  /** `depcruise --output-type json`. id = the dependency target (cycles name their path). */
  "depcruise-json": (text, opt = {}) =>
    (JSON.parse(text).summary?.violations ?? [])
      .filter((v) => keep(opt.rules)(v.rule?.name ?? ""))
      .map((v) => ({
        rule: `depcruise/${v.rule?.name}`,
        file: relFile(v.from),
        id: v.cycle?.length ? `cycle via ${v.cycle.map((c) => relFile(c.name ?? c)).join(" > ")}` : relFile(v.to),
      })),

  /**
   * `cargo clippy --message-format=json`: one JSON object per line. Keeps compiler messages with a
   * lint code, at their primary span. Throws on a failed build, so a compile error never reads as clean.
   */
  "cargo-json": (text, opt = {}) => {
    const out = [];
    let finished = null;
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("{")) continue;
      const m = JSON.parse(line);
      if (m.reason === "build-finished") finished = m.success;
      const msg = m.reason === "compiler-message" ? m.message : null;
      const rule = msg?.code?.code;
      if (!rule || !keep(opt.rules)(rule)) continue;
      const span = msg.spans?.find((s) => s.is_primary) ?? msg.spans?.[0];
      out.push({ rule, file: relFile(span?.file_name ?? "?"), id: stableText(msg.message) });
    }
    if (finished !== true) throw new Error(finished === false ? "cargo build failed" : "no build-finished message");
    return out;
  },

  /** `cargo shear --format json`. Unused dependencies keep their message as id; unlinked files become one finding each. */
  "cargo-shear-json": (text, opt = {}) =>
    (JSON.parse(text).findings ?? [])
      .flatMap((f) =>
        f.code?.endsWith("unlinked_files")
          ? String(f.message ?? "").split("\n").slice(1).filter(Boolean).map((p) => ({ rule: f.code, file: relFile(p.trim()), id: "unlinked file" }))
          : [{ rule: f.code, file: relFile(f.file ?? "Cargo.toml"), id: stableText(f.message) }],
      )
      .filter((f) => f.rule && keep(opt.rules)(f.rule)),

  /** Plain text, one finding per line: `path:line[:col] rule message`. vulture, radon, custom scripts. */
  lines: (text, opt = {}) =>
    text
      .split(/\r?\n/)
      .map((l) => l.match(/^(.+?):\d+(?::\d+)?:?\s+(\S+)\s*(.*)$/))
      .filter(Boolean)
      .map(([, file, rule, msg]) => ({ rule, file: relFile(file), id: stableText(msg) }))
      .filter((f) => keep(opt.rules)(f.rule)),
};

// ---- running the analysers ----------------------------------------------------------------

function loadJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${what}: ${path.relative(ROOT, file)} is missing or not valid JSON (${err.message}).`);
  }
}

/** Run one signal and return its tally. Analysers exit non-zero when they find something; only unparsable output fails. */
function runSignal(signal, tmp) {
  const sub = (s) => String(s).replaceAll("{tmp}", tmp);
  const res = spawnSync(signal.cmd, (signal.args ?? []).map(sub), {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    shell: process.platform === "win32", // npx, dotnet and friends are .cmd shims on Windows
  });
  if (res.error) throw new Error(`${signal.name}: could not run \`${signal.cmd}\` (${res.error.message}). ${signal.fix ?? ""}`);
  const parse = PARSERS[signal.parser];
  if (!parse) throw new Error(`${signal.name}: unknown parser "${signal.parser}". Known: ${Object.keys(PARSERS).join(", ")}.`);
  const text = signal.reportFile ? readFileSync(sub(signal.reportFile), "utf8") : res.stdout;
  try {
    return tally(signal.name, parse(text, signal));
  } catch (err) {
    const tail = (res.stderr || res.stdout || "").split(/\r?\n/).slice(-15).join("\n");
    throw new Error(`${signal.name}: output did not parse as ${signal.parser} (${err.message}). ${signal.fix ?? ""}\n${tail}`);
  }
}

function main(argv) {
  const mode = ["--init", "--shrink", "--report"].find((m) => argv.includes(m)) ?? "--check";
  const config = loadJson(path.join(HERE, "config.json"), "config");
  const tmp = mkdtempSync(path.join(os.tmpdir(), "maintainability-"));
  const actual = {};
  try {
    for (const s of config.signals ?? []) Object.assign(actual, runSignal(s, tmp));
  } catch (err) {
    console.log(`ERROR ${err.message}`);
    process.exit(1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const write = (entries) =>
    writeFileSync(
      BASELINE,
      JSON.stringify(
        {
          $comment: "Maintainability findings that predate the ratchet. This list may only shrink.",
          generatedBy: `${SELF} --shrink`,
          entries: Object.fromEntries([...Object.entries(entries)].sort(([a], [b]) => a.localeCompare(b))),
        },
        null,
        2,
      ) + "\n",
    );

  if (mode === "--report") {
    const per = {};
    for (const [k, n] of Object.entries(actual)) {
      const [sig, rule] = k.split(" | ");
      per[`${sig} ${rule}`] = (per[`${sig} ${rule}`] ?? 0) + n;
    }
    for (const [k, n] of [...Object.entries(per)].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)}  ${k}`);
    console.log(`${Object.values(actual).reduce((a, b) => a + b, 0)} finding(s) total.`);
    process.exit(0);
  }
  if (mode === "--init") {
    write(actual);
    console.log(`baseline written: ${Object.keys(actual).length} key(s). Commit it with the owner's approval.`);
    process.exit(0);
  }
  if (!existsSync(BASELINE)) {
    console.log(`ERROR baseline.json is missing. The owner creates it once with \`${SELF} --init\`.`);
    process.exit(1);
  }
  const baseline = loadJson(BASELINE, "baseline").entries ?? {};
  if (mode === "--shrink") {
    const next = shrink(actual, baseline);
    write(next);
    console.log(`baseline shrunk: ${Object.keys(baseline).length} → ${Object.keys(next).length} key(s).`);
    process.exit(0);
  }

  const { added, fixed } = compare(actual, baseline);
  for (const a of added)
    console.log(`ERROR new: ${a.key}${a.over > 1 ? ` (×${a.over})` : ""} — fix it (split the function or file, delete the dead code, extract the duplicate, respect the layer).`);
  for (const f of fixed) console.log(`ERROR fixed but still in baseline: ${f.key} — run \`${SELF} --shrink\` (safe: it only removes).`);
  if (added.length)
    console.log("Adding a finding to the baseline to make this check pass is forbidden unless the owner approved it — report it instead.");
  process.exit(added.length || fixed.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
