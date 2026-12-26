#!/usr/bin/env node
// Generated-files staleness check (`agent-check generated`).
// harness-version: 3.6.1 (init-harness).
//
//   node scripts/check-generated.mjs
//
// Regenerates every committed generated file into a temp dir outside the repo and diffs it against
// the committed copy. A diff fails and names the regen command. Only committed outputs belong here;
// gitignored build output does not. Every entry must also be listed under "Generated files" in
// AGENTS.md.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { INVENTORIES, SEALS, renderInventory, renderSeal } from "./guardrails/check.mjs";
import { print } from "./lib/print.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The generator registry. `file`: repo-relative committed output; `regen`: the command a human
// runs; `write(out)`: writes the fresh output to `out` without touching the committed file.
// For an external generator that only writes in place, point it at `out` through its CLI, e.g. with
// `import { execFileSync } from "node:child_process";`:
//   write: (out) => execFileSync("npx", ["openapi-typescript", "api.yaml", "-o", out], { shell: true })
export const GENERATORS = [
  ...INVENTORIES.map((inv) => ({
    file: `scripts/guardrails/${inv.file}`,
    regen: "node scripts/guardrails/check.mjs --update",
    write: (out) => writeFileSync(out, renderInventory(inv)),
  })),
  ...SEALS.map((seal) => ({
    file: `scripts/guardrails/${seal.file}`,
    regen: "node scripts/guardrails/check.mjs --update",
    write: (out) => writeFileSync(out, renderSeal(seal)),
  })),
];

const normalize = (text) => text.replaceAll("\r\n", "\n");

/** Generators whose committed file is missing or differs from a fresh regeneration. */
export function staleGenerators(generators, root = ROOT) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), `${path.basename(ROOT)}-generated-`));
  try {
    return generators.filter((g, i) => {
      const out = path.join(tmp, `${i}-${path.basename(g.file)}`);
      g.write(out);
      const committed = path.join(root, g.file);
      return (
        !existsSync(committed) || normalize(readFileSync(committed, "utf8")) !== normalize(readFileSync(out, "utf8"))
      );
    });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const stale = staleGenerators(GENERATORS);
  for (const g of stale)
    print(`ERROR \`${g.file}\` is stale or hand-edited. Never hand-edit it; regenerate with \`${g.regen}\`.`);
  process.exit(stale.length ? 1 : 0);
}
