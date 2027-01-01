# AGENTS.md

## Project
Checkr is a TypeScript library that validates XML documents against XSD schemas, in Node.js 18+ and
browsers. It ships to npm as ESM (`@jacksierkstra/checkr`) through release-please. How types resolve:
`docs/type-system.md`.

## Instruction priority
1. This file
2. Nested `AGENTS.md` in the directory you are working in
3. The task brief (`docs/backlog/active/`)
4. Canonical docs and ADRs: `docs/adr/`, `docs/type-system.md`
5. Existing code and nearby tests

Higher wins on **rules**: what to do, how, and what never to do. On **facts** — a path, a name, a
command, what the code does today — the repository wins over every doc, this file included. A doc
that names something the code does not have is stale: follow the code, and fix the stale line in
the same change or report it (file and line). **If two sources disagree on a rule — or docs and code
disagree on a constraint relevant to your change — stop and report it. Do not pick one.**

**must** / **never** are absolute. **should** is a strong default; deviating requires a stated
reason. **may** is optional. Conditional qualifiers ("when affected") scope a rule to changes that
touch that concern — they are not discretion to skip a guardrail.

## Read order
1. This file. 2. The nested `AGENTS.md` for the area you touch. 3. The brief, then only the docs its
`required_context` names. Adding an XSD feature: also `docs/adding-an-xsd-feature.md`.

Never read for orientation: `node_modules/`, `dist/`, `coverage/`, `docs/backlog/legacy/`,
`docs/backlog/archive/`, `CHANGELOG.md`.

**Stop reading when you know:** the task goal, the affected area, the constraints that apply, the
files you will change, and the verification command.

## Boundaries
- Three responsibilities, wired in `Checkr` and never merged: `XMLParserImpl` (XML string to DOM),
  `XSDParserImpl` (XSD string to `Schema`, ADR-035), `ValidatorImpl` (DOM plus schema to errors).
- `src/index.ts` exports only `Checkr`, `ValidationResult`, `ValidationError` and `ValidationErrorCode`.
  Everything else is internal (ADR-021). Enforced by `guardrails`.
- No new dependency without owner approval. The only runtime dependency is `@xmldom/xmldom`, the
  `DOMParser` fallback for Node.js (ADR-017); only `src/lib/xml/parser.ts` may import it. Enforced by
  `guardrails` (the inventory) and `maintainability` (the import).
- Imports in `src/lib/` point one way: `core`, `validator`, `xsd`, `xml`, `types`. No cycles. Enforced by
  `maintainability`.
- Output is ESM-only. Never add a `require` export condition or CJS output (ADR-022).
- checkr never reads a file or network. Other schema documents (`xs:import`, `xs:include`, `xs:redefine`,
  `xs:override`) come only from the caller, through `resolveSchema` (ADR-036).
- Do not increase complexity or reduce correctness. A change that makes behaviour less predictable is wrong.

## Generated files — never hand-edit
| File | Regenerate with |
| --- | --- |
| `scripts/guardrails/npm-dependencies.json` | `node scripts/guardrails/check.mjs --update` |
| `scripts/guardrails/public-api.json` | `node scripts/guardrails/check.mjs --update` |

## Git
Commit directly on `main`. Never create a branch unless explicitly told to. Commit only when asked;
push only when asked.

Messages follow [Conventional Commits](https://www.conventionalcommits.org/); release-please derives
the version from them, and CI runs `commitlint` on pull requests. Breaking changes take a `!` suffix or a
`BREAKING CHANGE:` footer. Example: `fix: correct minOccurs default when attribute is absent`.

## Verification
```
node scripts/agent-check.mjs <target...> [--dry-run] [--require-scope] [--verbose]
```
Each check prints exactly `NAME_PASS (Ns)` or `NAME_FAIL (Ns)`. Grep the marker; never interpret
prose. Never pipe output to a file in the repo; never load passing output into context. On failure,
re-run only the smallest failing target with `--verbose`, fix, re-run it, then close with `auto`.

**`auto` closes every task.** It maps the uncommitted paths to the checks they can break (first
match wins; unmapped paths run everything) and always runs the cheap repo-wide checks.

| You changed | Smallest target |
| --- | --- |
| One source or test file, inner loop | `npx vitest run <file>` or `npx vitest run -t "<name>"` |
| Library source, behaviour | `test`, then `conformance` |
| Types, exports, module paths | `build` |
| Formatting or lint (auto-fix: `npm run lint:fix`, `npm run format`) | `lint` |
| Function size, duplication, dead code, layers | `maintainability` |
| Briefs or the ledger | `tasks` |
| Docs, paths or commands named in docs | `structure` |
| Dependencies or `src/index.ts` exports | `guardrails` |
| Harness scripts or config | `harness-tests` |

Explicit-only (never run by `auto` or `full`): `benchmark`, when a change targets performance (it compares
the working copy with `HEAD`, or with another commit through `npm run benchmark -- --ref <ref>`, and the first run downloads schemas);
`conformance`, the W3C XSD tests (the first run downloads them), when a change alters validation or parsing.

`auto` rule table, generated from `RULES` in `scripts/agent-check.config.mjs`. After changing `RULES`,
replace it with the output of `node scripts/agent-check.mjs --print-rules`; the always-on
`rules-table` check fails while the two differ.

<!-- BEGIN:agent-check-rules -->
| Paths | Runs | Why |
| --- | --- | --- |
| `^docs\/` | always-on only | docs and backlog; always-on checks cover them |
| `^[^/]+\.md$` | always-on only | root docs; always-on structure check covers them |
| `(^\|\/)(AGENTS\|CLAUDE)\.md$` | always-on only | nested agent docs; always-on checks cover them |
| `^\.scratch\/` | always-on only | owner scratch notes, not built |
| `^src\/.*\.test\.ts$` | `lint`, `maintainability`, `test` | tests; excluded from the build |
| `^src\/` | `lint`, `maintainability`, `build`, `test` | library source |
| `^scripts\/` | everything | harness scripts |
| `^\.claude\/` | everything | harness commands |
| `^(package(-lock)?\.json\|tsconfig(\.build)?\.json\|(vitest\|eslint)\.config\.[jt]s\|\.prettier(rc\|ignore)\|knip\.json\|\.dependency-cruiser\.cjs\|eslint\.maintainability\.config\.mjs)$` | everything | shared build config |
<!-- END:agent-check-rules -->

CI runs raw commands, never `agent-check`: today `npm test`, `npm run conformance` and `npm run benchmark`, so `lint` is proven
locally.

## Maintainability
The ratchet (`node scripts/maintainability/ratchet.mjs`) fails new complexity, size, dead-code,
duplication and layering findings. Never add to its baseline to pass; fix or report. When you fix a
listed finding, run it with `--shrink`; only the owner runs `--init`. While you write code:
`docs/maintainability.md`. The same rules hold for the W3C baselines in `scripts/conformance/`, `baseline.json` for
XSD 1.0 and `baseline-1.1.json`: shrink them with `npm run conformance -- --shrink`. `scripts/conformance/unreachable.json` lists the
tests that cannot pass, each with a reason and the versions for which it holds; only the owner approves an addition.

## Definition of Done
The change is complete, every rule above holds, the targeted check passes, then `auto` passes.
**No leftovers:** nothing the change made unused survives it. That covers orphaned files, dead exports,
the old side of a migration, commented-out code, debug output, and TODOs without a brief id.
Leftovers older than your change go in a brief, not into your diff.
Report exactly — `Targets selected` is the `AGENT_CHECK_TARGETS:` line from the run, copied verbatim:

```md
Verification complete.

- Targeted check: PASS
- Scoped verification (`auto`): PASS
- Targets selected: <the AGENT_CHECK_TARGETS line from the run, verbatim>
- Passing output was not loaded into context
- No verification logs were created
```

Guardrails: never edit a baseline in `scripts/guardrails/` to make a check pass. A plain `--update`
only drops removed entries; accepting an addition needs `--update --approve=<brief-id>` naming the
brief that the owner approved it in. Without that, report the violation instead.

## Work tracking
Tasks are briefs in `docs/backlog/`. Read `docs/backlog/AGENTS.md` before you write, close or
batch-run a brief, or supersede an ADR. Half-formed ideas go in `docs/DRAFTS.md`, which carries its
own protocol.

**Docs cleanup:** after a change that alters behaviour, run `/docs-cleanup <paths touched>`.

## Harness improvement
If a task exposes stale docs, a broken command, or a missing guardrail, fix it in the same change.
If you cannot, report the exact gap — file, line, and what is wrong.
