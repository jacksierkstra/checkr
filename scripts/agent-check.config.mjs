// agent-check configuration — every repo-specific value lives here; agent-check.mjs is generic.
const node = process.execPath;
const npm = ["node_modules", "npm"];

// Cheapest first — `full` and `auto` run them in this order.
// cmds(ctx) returns [cmd, args, spawnOptions?] tuples, run in sequence; the first non-zero exit fails
// the check. `needs` are environment prerequisites checked first, each failing with a sentence
// that names the fix: "node_modules", a tool name ("npm"), or { cmd, args, fix }.
export const CHECKS = {
  tasks: { cmds: (ctx) => [[node, ["scripts/validate-tasks.mjs", "--strict", ...ctx.taskArgs]]] },
  structure: { cmds: () => [[node, ["scripts/validate-structure.mjs"]]] },
  guardrails: { cmds: () => [[node, ["scripts/guardrails/check.mjs"]]] },
  generated: { cmds: () => [[node, ["scripts/check-generated.mjs"]]] },
  "harness-tests": { cmds: () => [[node, ["--test", "scripts/harness.test.mjs", "scripts/maintainability/ratchet.test.mjs", "scripts/conformance/run.test.mjs"]]] },
  // format:check also covers src/benchmark, which ESLint ignores.
  lint: { needs: npm, cmds: () => [["npm", ["run", "format:check"]], ["npm", ["run", "lint"]]] },
  maintainability: { needs: npm, cmds: () => [[node, ["scripts/maintainability/ratchet.mjs"]]] },
  // The build type-checks src/ (tests and benchmark excluded); there is no separate typecheck script.
  build: { needs: npm, cmds: () => [["npm", ["run", "build"]]] },
  test: { needs: npm, cmds: () => [["npm", ["test"]]] },
};

// Explicit-only: run when named, never by `auto` or `full`.
export const EXPLICIT = {
  benchmark: { needs: npm, cmds: () => [["npm", ["run", "benchmark"]]] },
  // W3C XSD test suite; the first run downloads it.
  conformance: { needs: ["node_modules", "npm", "git"], cmds: () => [["npm", ["run", "conformance"]]] },
};

// Repo-wide inputs: always run in `auto`, never scoped. Keep these cheap. The engine adds its
// built-in `rules-table` check in front of these; do not list it here.
export const ALWAYS_ON = ["tasks", "structure", "guardrails", "generated", "harness-tests"];

// `auto` rule table — first match wins; `why` is printed by --dry-run. AGENTS.md carries this table
// as printed by `agent-check.mjs --print-rules`; the always-on `rules-table` check fails when the two
// differ. FULL escalates to every check.
// Unmapped paths fall through to FULL, so a stale table fails safe.
export const FULL = "FULL";
export const RULES = [
  { re: /^docs\//, targets: [], why: "docs and backlog; always-on checks cover them" },
  { re: /^[^/]+\.md$/, targets: [], why: "root docs; always-on structure check covers them" },
  { re: /(^|\/)(AGENTS|CLAUDE)\.md$/, targets: [], why: "nested agent docs; always-on checks cover them" },
  { re: /^\.scratch\//, targets: [], why: "owner scratch notes, not built" },
  { re: /^src\/benchmark\//, targets: ["lint", "maintainability"], why: "benchmark; not built or tested" },
  { re: /^src\/.*\.test\.ts$/, targets: ["lint", "maintainability", "test"], why: "tests; excluded from the build" },
  { re: /^src\//, targets: ["lint", "maintainability", "build", "test"], why: "library source" },
  { re: /^scripts\//, targets: FULL, why: "harness scripts" },
  { re: /^\.claude\//, targets: FULL, why: "harness commands" },
  {
    re: /^(package(-lock)?\.json|tsconfig(\.build)?\.json|(vitest|eslint)\.config\.[jt]s|\.prettier(rc|ignore)|knip\.json|\.dependency-cruiser\.cjs|eslint\.maintainability\.config\.mjs)$/,
    targets: FULL,
    why: "shared build config",
  },
];

// Backlog briefs: when a change touches only briefs, `tasks` validates just those files.
export const BRIEFS = { dir: "docs/backlog/", file: /\/CK-\d+[^/]*\.md$/ };
