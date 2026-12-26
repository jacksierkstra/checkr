// Ratchet tests: node --test scripts/maintainability/ratchet.test.mjs
// maintainability-version: 1.1.1 (maintainability skill).
import assert from "node:assert/strict";
import { test } from "node:test";

import { PARSERS, compare, relFile, shrink, stableText, tally } from "./ratchet.mjs";

test("keys survive line moves and changed measurements", () => {
  const a = tally("lint", [{ rule: "complexity", file: "src/a.ts", id: stableText("complexity of 17") }]);
  const b = tally("lint", [{ rule: "complexity", file: "src/a.ts", id: stableText("complexity of 21") }]);
  assert.deepEqual(a, b);
});

test("compare: new findings and fixed ones are both reported", () => {
  const { added, fixed } = compare({ x: 2, y: 1 }, { x: 1, z: 1 });
  assert.deepEqual(added, [{ key: "x", over: 1 }, { key: "y", over: 1 }]);
  assert.deepEqual(fixed, [{ key: "z", under: 1 }]);
});

test("shrink never admits a finding", () => {
  assert.deepEqual(shrink({ x: 5, y: 1, new: 3 }, { x: 2, y: 4, gone: 1 }), { x: 2, y: 1 });
});

test("relFile normalises absolute paths, URIs and separators", () => {
  assert.equal(relFile("C:\\repo\\src\\a.ts", "C:\\repo"), "src/a.ts");
  assert.equal(relFile("file:///C:/repo/src/a.ts", "C:/repo"), "src/a.ts");
  assert.equal(relFile("./src/a.ts", "/x"), "src/a.ts");
  assert.equal(relFile("file:///home/me/repo/src/a.ts", "/home/me/repo"), "src/a.ts");
});

test("eslint-json keeps only the configured rules", () => {
  const out = JSON.stringify([
    { filePath: "/r/src/a.ts", messages: [{ ruleId: "max-lines", message: "File has too many lines (512)." }, { ruleId: "semi", message: "x" }] },
  ]);
  assert.deepEqual(PARSERS["eslint-json"](out, { rules: ["max-lines", "complexity"] }).map((f) => f.rule), ["max-lines"]);
});

test("sarif, knip, jscpd, depcruise, cargo-json, cargo-shear-json and lines parse to findings", () => {
  const sarif = JSON.stringify({ runs: [{ results: [{ ruleId: "CA1502", message: { text: "complexity 30" }, locations: [{ physicalLocation: { artifactLocation: { uri: "src/A.cs" } } }] }] }] });
  assert.deepEqual(PARSERS.sarif(sarif), [{ rule: "CA1502", file: "src/A.cs", id: "complexity #" }]);

  const knip = JSON.stringify({ files: ["src/dead.ts"], issues: [{ file: "src/a.ts", exports: [{ name: "foo" }], enumMembers: { Color: [{ name: "Red" }] }, dependencies: [] }] });
  assert.deepEqual(PARSERS["knip-json"](knip).map((f) => `${f.rule}:${f.id}`), ["knip/files:unused file", "knip/exports:foo", "knip/enumMembers:Color.Red"]);

  const jscpd = JSON.stringify({ duplicates: [{ firstFile: { name: "src/b.ts" }, secondFile: { name: "src/a.ts" } }], statistics: { total: { percentage: 7.2 } } });
  assert.deepEqual(PARSERS["jscpd-json"](jscpd, { maxPercentage: 5 }).map((f) => `${f.rule}:${f.file}:${f.id}`), ["jscpd/clone:src/a.ts:src/b.ts", "jscpd/percentage:.:over 5%"]);

  const dep = JSON.stringify({ summary: { violations: [{ from: "src/ui/a.ts", to: "src/db/b.ts", rule: { name: "ui-not-to-db" } }] } });
  assert.deepEqual(PARSERS["depcruise-json"](dep), [{ rule: "depcruise/ui-not-to-db", file: "src/ui/a.ts", id: "src/db/b.ts" }]);

  const msg = (code, file, text) =>
    JSON.stringify({ reason: "compiler-message", message: { code: code && { code }, message: text, spans: [{ file_name: "src/x.rs", is_primary: false }, { file_name: file, is_primary: true }] } });
  const cargo = [
    msg("clippy::too_many_lines", "src\\ui\\mod.rs", "this function has too many lines (88/60)"),
    msg("clippy::collapsible_if", "src/a.rs", "this `if` statement can be collapsed"),
    msg(null, "src/a.rs", "3 warnings emitted"),
    JSON.stringify({ reason: "build-finished", success: true }),
  ].join("\n");
  assert.deepEqual(PARSERS["cargo-json"](cargo, { rules: ["clippy::too_many_lines"] }), [{ rule: "clippy::too_many_lines", file: "src/ui/mod.rs", id: "this function has too many lines (#/#)" }]);
  assert.throws(() => PARSERS["cargo-json"](JSON.stringify({ reason: "build-finished", success: false })), /build failed/);
  assert.throws(() => PARSERS["cargo-json"](""), /no build-finished/);

  const shear = JSON.stringify({
    summary: { errors: 1, warnings: 1 },
    findings: [
      { code: "shear/unused_dependency", message: "unused dependency `anyhow`", file: "Cargo.toml" },
      { code: "shear/unlinked_files", message: "2 unlinked files in `rt`\nsrc/orphan.rs\nsrc\\old.rs" },
    ],
  });
  assert.deepEqual(PARSERS["cargo-shear-json"](shear).map((f) => `${f.rule}:${f.file}:${f.id}`), [
    "shear/unused_dependency:Cargo.toml:unused dependency `anyhow`",
    "shear/unlinked_files:src/orphan.rs:unlinked file",
    "shear/unlinked_files:src/old.rs:unlinked file",
  ]);

  assert.deepEqual(PARSERS.lines("app/x.py:12: unused-function 'f' (60% confidence)\nnoise"), [{ rule: "unused-function", file: "app/x.py", id: "'f' (#% confidence)" }]);
});
