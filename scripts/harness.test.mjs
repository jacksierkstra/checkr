// Harness tests (`agent-check harness-tests`): node --test scripts/harness.test.mjs
// harness-version: 3.7.1 (init-harness). The generic tests below hold for every install; the
// SAMPLES table is this repo's — update SAMPLES whenever RULES changes. Tests for an optional script
// skip when that script is not installed.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ALWAYS_ON,
  EXPLICIT,
  ORDER,
  RULES,
  applyScopeExclusions,
  parsePorcelain,
  rulesTable,
  rulesTableProblems,
  selectTargets,
} from "./agent-check.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** An optional script's exports, or null when this install does not have it. */
const optional = async (rel) => (existsSync(path.join(HERE, rel)) ? import(`./${rel}`) : null);
const generated = await optional("check-generated.mjs");
const guardrails = await optional("guardrails/check.mjs");
const structure = await optional("validate-structure.mjs");
const tasks = await optional("validate-tasks.mjs");

// ---- repo-specific -------------------------------------------------------------------------------
/** One sample path per RULES row, with the exact targets `auto` must select for it alone. */
const SAMPLES = {
  "docs/backlog/LEDGER.md": ALWAYS_ON,
  "README.md": ALWAYS_ON,
  "src/AGENTS.md": ALWAYS_ON,
  "src/CLAUDE.md": ALWAYS_ON,
  ".scratch/notes.md": ALWAYS_ON,
  "src/benchmark/run.ts": [...ALWAYS_ON, "lint", "maintainability"],
  "src/lib/xml/parser.test.ts": [...ALWAYS_ON, "lint", "maintainability", "test"],
  "src/index.ts": [...ALWAYS_ON, "lint", "maintainability", "build", "test"],
  "scripts/agent-check.mjs": ORDER,
  ".claude/commands/x.md": ORDER,
  "package.json": ORDER,
  "tsconfig.build.json": ORDER,
  "vitest.config.ts": ORDER,
  ".prettierrc": ORDER,
  "knip.json": ORDER,
  ".dependency-cruiser.cjs": ORDER,
  "eslint.maintainability.config.mjs": ORDER,
};
// --------------------------------------------------------------------------------------------------

test("auto: no changes runs only always-on checks", () => {
  assert.deepEqual(selectTargets([]), ORDER.filter((t) => ALWAYS_ON.includes(t)));
});

test("auto: every RULES row has a SAMPLES entry and every SAMPLES entry matches a row", () => {
  const hit = new Set();
  for (const [p, expected] of Object.entries(SAMPLES)) {
    const row = RULES.findIndex((r) => r.re.test(p));
    assert.ok(row >= 0, `SAMPLES entry ${p} matches no RULES row`);
    hit.add(row);
    assert.deepEqual(selectTargets([p]), expected, p);
  }
  assert.deepEqual(
    [...hit].sort((a, b) => a - b),
    RULES.map((_, i) => i),
    "every RULES row needs a SAMPLES entry that it matches first",
  );
});

test("auto: an unmapped path escalates to every check", () => {
  assert.deepEqual(selectTargets(["some/unmapped/file.xyz"]), ORDER);
});

test("auto: always-on checks are real checks", () => {
  for (const t of ALWAYS_ON) assert.ok(ORDER.includes(t), t);
});

test("agent-check: explicit-only targets are never selected by auto or full", () => {
  for (const name of Object.keys(EXPLICIT)) {
    assert.ok(!ORDER.includes(name), name);
    assert.ok(!selectTargets(Object.keys(SAMPLES)).includes(name), name);
  }
});

test("rules-table: the printed table passes; a deleted row, changed Runs cell or blank why fails by name", () => {
  const rules = [
    { re: /^docs\//, targets: [], why: "docs" },
    { re: /^(a|b)\//, targets: ["lint", "test"], why: "code" },
    { re: /^scripts\//, targets: "FULL", why: "harness" },
  ];
  const doc = (table) => `x\n<!-- BEGIN:agent-check-rules -->\n${table}\n<!-- END:agent-check-rules -->\n`;
  const table = rulesTable(rules);
  assert.deepEqual(rulesTableProblems(doc(table.replace(/ \| /g, "  |   ")), rules), []);
  for (const broken of [
    table.replace(/^.*\| code \|$/m, ""),
    table.replace("`lint`, `test`", "`lint`"),
    table.replace("| code |", "|  |"),
  ])
    assert.match(rulesTableProblems(doc(broken), rules)[0], /rule "code"/);
  assert.match(rulesTableProblems(doc(table), [{ re: /x/, targets: [], why: " " }])[0], /empty `why`/);
  assert.match(rulesTableProblems(null, rules).join(), /AGENTS\.md is missing.*--print-rules/);
  assert.match(rulesTableProblems(table, rules).join(), /no <!-- BEGIN.*--print-rules/);
});

test("parsePorcelain handles -z output, spaces and untracked", () => {
  assert.deepEqual(parsePorcelain(" M src/a b.ts\0?? docs/x.md\0D  public/y.svg\0"), [
    "src/a b.ts",
    "docs/x.md",
    "public/y.svg",
  ]);
  assert.deepEqual(parsePorcelain(""), []);
});

test("scope exclusions drop exact paths and whole trees", () => {
  assert.deepEqual(applyScopeExclusions(["a.md", "b/c.md", "b/d.md", "e.md"], "a.md, b/"), ["e.md"]);
  assert.deepEqual(applyScopeExclusions(["a.md"], undefined), ["a.md"]);
});

test("generated: every registered generator matches its committed file", { skip: !generated }, () => {
  assert.deepEqual(
    generated.staleGenerators(generated.GENERATORS).map((g) => g.file),
    [],
  );
});

const fake = (file) => ({ file, regen: "x", write: (out) => writeFileSync(out, "a\nb\n") });

test("generated: a hand-edited or missing file is stale; line endings are not", { skip: !generated }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-gen-test-"));
  try {
    writeFileSync(path.join(root, "ok.txt"), "a\r\nb\r\n");
    writeFileSync(path.join(root, "edited.txt"), "a\nB\n");
    assert.deepEqual(
      generated.staleGenerators([fake("ok.txt"), fake("edited.txt"), fake("missing.txt")], root).map((g) => g.file),
      ["edited.txt", "missing.txt"],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("guardrails: dependency extractors ignore versions and pins", { skip: !guardrails }, () => {
  const { diff, extractMavenDependencies, extractNpmDependencies } = guardrails;
  assert.deepEqual(extractNpmDependencies({ dependencies: { b: "1" }, devDependencies: { a: "^2" } }), ["b", "dev:a"]);
  const pom = `<project><dependencyManagement><dependencies><dependency><groupId>pin</groupId><artifactId>x</artifactId></dependency></dependencies></dependencyManagement>
    <dependencies><dependency><groupId>g</groupId><artifactId>a</artifactId></dependency>
    <dependency><groupId>g</groupId><artifactId>t</artifactId><scope>test</scope></dependency></dependencies></project>`;
  assert.deepEqual(extractMavenDependencies(pom), ["g:a", "test:g:t"]);
  assert.deepEqual(diff(["a", "c"], ["a", "b"]), { added: ["c"], removed: ["b"] });
});

test("guardrails: seal digest ignores line endings; seal diff reports edits", { skip: !guardrails }, () => {
  const { diffSeals, sealDigest } = guardrails;
  assert.equal(sealDigest("a\r\nb\r\n"), sealDigest("a\nb\n"));
  assert.notEqual(sealDigest("a\nb\n"), sealDigest("a\nc\n"));
  assert.deepEqual(diffSeals({ a: "1", b: "x", c: "3" }, { a: "1", b: "2", d: "4" }), {
    edited: ["b"],
    added: ["c"],
    removed: ["d"],
  });
});

test("guardrails: removals are free, additions and seal changes need approval", { skip: !guardrails }, () => {
  const { approvals, updateBlockers } = guardrails;
  const base = { entries: ["a", "b"] };
  assert.deepEqual(updateBlockers("inventory", "deps", ["a"], base), []);
  assert.equal(updateBlockers("inventory", "deps", ["a", "b", "c"], base).length, 1);
  assert.deepEqual(updateBlockers("inventory", "deps", ["a", "b", "c"], base, { approve: "XX-1" }), []);
  assert.deepEqual(updateBlockers("inventory", "deps", ["a", "b", "c"], base, { gated: false }), []);
  assert.deepEqual(updateBlockers("inventory", "deps", ["c"], null), [], "a missing baseline is created");
  assert.equal(updateBlockers("inventory", "deps", ["c"], undefined).length, 1, "a malformed one needs --force");
  const seal = { entries: { x: "1" } };
  assert.equal(updateBlockers("seal", "s", { x: "1", y: "2" }, seal).length, 1);
  assert.deepEqual(updateBlockers("seal", "s", { x: "1", y: "2" }, seal, { approve: "XX-1" }), []);
  assert.equal(updateBlockers("seal", "s", { x: "9" }, seal, { approve: "XX-1" }).length, 1);
  assert.deepEqual(updateBlockers("seal", "s", { x: "9" }, seal, { approve: "XX-1", force: true }), []);
  assert.deepEqual(approvals(["a", "c"], { a: "XX-0", b: "XX-0" }, ["c"], "XX-1"), { a: "XX-0", c: "XX-1" });
  assert.deepEqual(approvals(["a"], undefined, [], ""), {});
});

test("guardrails: a superseded ADR needs a brief that names it", { skip: !guardrails }, () => {
  const { supersededWithoutRemoval } = guardrails;
  const adrs = [
    { file: "docs/adr/0001-rest.md", text: "---\nstatus: superseded by ADR-0004\n---\n# REST" },
    { file: "docs/adr/0002-db.md", text: "**Status:** superseded by ADR-5\n# DB" },
    { file: "docs/adr/0003-ok.md", text: "status: accepted\n# OK" },
  ];
  const problems = supersededWithoutRemoval(adrs, [{ file: "b.md", text: "Remove remnants of ADR-1." }]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /0002-db\.md.*ADR-5/);
  assert.deepEqual(supersededWithoutRemoval(adrs, [{ file: "b.md", text: "ADR-0001 and adr-2" }]), []);
});

test("doc-rot linter picks repo paths, skips globs and placeholders", { skip: !structure }, () => {
  const { linkedPaths, namedPaths } = structure;
  assert.deepEqual(namedPaths("see `scripts/agent-check.mjs:12`, `scripts/**/*.mjs`, `docs/<x>.md`, `node_modules/x`"), [
    "scripts/agent-check.mjs",
  ]);
  assert.deepEqual(linkedPaths("[a](adr/1.md) [b](../x.md#y) [c](#files) [d](https://x.io/a.md)", "docs/a.md"), [
    "docs/adr/1.md",
    "x.md",
  ]);
});

test("doc-rot linter picks commands and counts AGENTS.md lines outside BEGIN/END blocks", { skip: !structure }, () => {
  const { budgetLines, namedCommands } = structure;
  const text = [
    "`npm run lint`, `cd web && pnpm run dev`, `node -e \"1\"`, `npm run <x>`, `yarn lint`",
    "`mise exec node@18 -- node scripts/agent-check.mjs full` `make -C tools gen` `just e2e arg`",
    "```sh",
    "$ npm --prefix api run start",
    "```",
  ].join("\n");
  assert.deepEqual(
    namedCommands(text).map((c) => [c.tool, c.name, c.dir]),
    [
      ["npm", "lint", null],
      ["pnpm", "dev", "web"],
      ["node", "scripts/agent-check.mjs", null],
      ["make", "gen", "tools"],
      ["just", "e2e", null],
      ["npm", "start", "api"],
    ],
  );
  assert.equal(budgetLines("a\n<!-- BEGIN:x -->\nb\nc\n<!-- END:x -->\nd\n"), 2);
  assert.equal(budgetLines("a\n<!-- BEGIN:x -->\nb\n"), 3);
});

test("doc-rot linter reads only a command's own words", { skip: !structure }, () => {
  const names = (cmd) => structure.namedCommands(`\`\`\`\n${cmd}\n\`\`\`\n`).map((c) => c.name);
  assert.deepEqual(names("make check   # node x.mjs full; make gone"), ["check"]);
  assert.deepEqual(names("# make gone"), []);
  assert.deepEqual(names("make deploy TAG=1 \\"), ["deploy"]);
  assert.deepEqual(names('make check TARGET="yaml lint"'), ["check"]);
  assert.deepEqual(names("make check MSG='a # b' build  # don't"), ["check", "build"]);
  const [cmd] = structure.namedCommands('`make check TARGET="yaml lint"`');
  assert.equal(cmd.raw, 'make check TARGET="yaml lint"');
});

// ---- backlog briefs ------------------------------------------------------------------------------
const { ID_RE, parseBrief, parseLedger, validate } = tasks ?? {};
const ID = tasks ? `${ID_RE.source.match(/^\^([A-Za-z]+)-/)[1]}-001` : "";
const brief = (status, extra = {}) => {
  const s = { verification: "", outcome: "", ac: "- works", ...extra };
  return `---
id: ${ID}
title: T
area: app
priority: P2
status: ${status}
depends_on: []
required_context: []
optional_context: []
estimate: S
---
## Context
x
\`\`\`md
## Not a section inside a fence
\`\`\`
## Must Follow
## Do Not
## Deliver
## Acceptance Criteria
${s.ac}
## Out of Scope
## Risks
## Dependencies
## Verification
${s.verification}
## Decision/Outcome
<!-- filled in after -->
${s.outcome}
`;
};
const ledger = (status) => `| id | title | status | priority |\n|---|---|---|---|\n| ${ID} | T | ${status} | P2 |\n`;
const active = `docs/backlog/active/${ID}-t.md`;
const archived = `docs/backlog/archive/${ID}-t.md`;

test("briefs: valid todo brief passes; fenced headings are not sections", { skip: !tasks }, () => {
  assert.deepEqual(validate([{ file: active, text: brief("todo") }], ledger("todo")), []);
  assert.ok(!("Not a section inside a fence" in parseBrief(brief("todo")).sections));
});

test("briefs: touches_harness is optional and must be true or false", { skip: !tasks }, () => {
  const withFlag = (v) => brief("todo").replace("estimate: S", `estimate: S\ntouches_harness: ${v}`);
  assert.deepEqual(validate([{ file: active, text: withFlag("true") }], ledger("todo")), []);
  assert.deepEqual(validate([{ file: active, text: withFlag("false") }], ledger("todo")), []);
  assert.match(validate([{ file: active, text: withFlag("yes") }], ledger("todo")).join(), /touches_harness/);
});

test("briefs: done requires Decision/Outcome, Verification and archival", { skip: !tasks }, () => {
  const errs = validate([{ file: active, text: brief("done") }], ledger("done"));
  assert.ok(errs.some((e) => e.includes("Decision/Outcome")));
  assert.ok(errs.some((e) => e.includes("Verification")));
  assert.ok(errs.some((e) => e.includes("archive")));
  const ok = brief("done", { verification: "node scripts/agent-check.mjs auto", outcome: "Shipped." });
  assert.deepEqual(validate([{ file: archived, text: ok }], ledger("done")), []);
});

test("briefs: ledger mismatch, duplicate ids, missing AC bullet, section order are errors", { skip: !tasks }, () => {
  assert.ok(validate([{ file: active, text: brief("todo") }], ledger("in_progress"))[0].includes("ledger says"));
  const dup = validate(
    [
      { file: active, text: brief("todo") },
      { file: active.replace("-t.md", "-b.md"), text: brief("todo") },
    ],
    ledger("todo"),
  );
  assert.ok(dup.some((e) => e.includes("duplicate id")));
  assert.ok(validate([{ file: active, text: brief("todo", { ac: "none" }) }], ledger("todo"))[0].includes("bullet"));
  const swapped = brief("todo").replace("## Must Follow\n## Do Not\n", "## Do Not\n## Must Follow\n");
  assert.ok(validate([{ file: active, text: swapped }], ledger("todo")).some((e) => e.includes("out of order")));
});

const withCtx = (status, extra) =>
  brief(status, extra).replace("required_context: []", "required_context: [docs/gone.md]");
const exists = (p) => p !== "docs/gone.md";

test("briefs: active briefs must name existing context paths; archived ones are history", { skip: !tasks }, () => {
  assert.ok(
    validate([{ file: active, text: withCtx("todo") }], ledger("todo"), null, exists).some((e) =>
      e.includes("required_context `docs/gone.md` does not exist"),
    ),
  );
  const done = withCtx("done", { verification: "x", outcome: "y" });
  assert.deepEqual(validate([{ file: archived, text: done }], ledger("done"), null, exists), []);
});

test("briefs: ledger columns are found by header; scope limits errors", { skip: !tasks }, () => {
  assert.deepEqual(parseLedger(`| status | id |\n|---|---|\n| todo | ${ID} |\n`), { [ID]: { status: "todo" } });
  const briefs = [{ file: active, text: "no frontmatter" }];
  assert.deepEqual(validate(briefs, ledger("todo"), new Set(["docs/backlog/active/other.md"])), []);
});
