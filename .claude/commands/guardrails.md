---
description: Build (or review) repo-specific reuse guardrails
argument-hint: "[init|review]"
---

Mode: $1 (default: init if `scripts/guardrails/config.json` lists only the dependency inventory,
else review)

You are building an enforcement mechanism, not doing an audit. Output is
config + checks wired into this repo's harness. Follow the steps in order and
respect the budgets — they exist to keep this cheap.

Harness layout this command writes into:
- `scripts/guardrails/config.json` — the durable record: every rule, `enforcedBy`, `why`.
- `scripts/guardrails/check.mjs` — closed-set inventories (`INVENTORIES`), content seals
  (`SEALS`), and invariants (`INVARIANTS`) for rules no linter can express. Baselines are JSON
  beside it, rebased only by `node scripts/guardrails/check.mjs --update` (additions also need
  `--approve=<brief-id>`; re-sealing an edited file also needs `--force`).
- The `guardrails` target of `scripts/agent-check.mjs` runs it; linter rules run under `lint`.

## 1. Fingerprint the repo (no source reading, ~6 commands max)

    git ls-files | sed 's/.*\.//' | sort | uniq -c | sort -rn | head -15
    git ls-files | cut -d/ -f1-2 | sort -u | head -40
    git ls-files -- '*package.json' '*pyproject.toml' go.mod Cargo.toml \
      '*.csproj' Gemfile composer.json build.gradle* | head
    git ls-files | grep -iE 'eslint|biome|ruff|flake8|pre-commit|dependency-cruiser|import.?linter|archunit|\.editorconfig' | head

Read at most ONE manifest file, in full, and nothing else. Stop when you can
name: language(s), package manager, test runner, lint/format tooling already
present, and the top-level source layout.

## 2. Find the canonical modules from evidence, not from reading code

Import frequency is the signal — the thing everyone already imports is the
thing new code should reuse. Adapt the pattern to the language:

    # JS/TS
    git ls-files '*.ts' '*.tsx' '*.js' | xargs grep -hoE "from ['\"][^'\"]+" \
      | sort | uniq -c | sort -rn | head -30
    # Python
    git ls-files '*.py' | xargs grep -hoE '^(from|import) [a-zA-Z_.]+' \
      | sort | uniq -c | sort -rn | head -30
    # Go
    git ls-files '*.go' | xargs grep -hoE '"[a-z0-9./-]+"' | sort | uniq -c | sort -rn | head -30

Then derive candidates:
- **Wrapper bypass** — an internal module wraps a dependency, but the raw
  dependency is still imported directly somewhere. Rule: ban the raw import.
- **Competing siblings** — two modules with overlapping names/purposes both
  imported (`ui/Modal` and `components/Dialog`). Rule: inventory + a note that
  one is canonical. Confirm with the user which.
- **Layer leaks** — imports pointing the wrong way across your top-level dirs.
  Rule: boundary check.
- **Closed sets** — categories that should not grow silently: shared
  components, direct dependencies, env vars, routes, DB tables, feature flags.
  Rule: inventory baseline.

Cap: 12 candidates. Rank by number of files affected.

## 3. Pick the enforcement tool (native beats custom)

Prefer what the ecosystem already gives you, in this order:
1. A linter already installed here → add rules to its existing config.
2. The ecosystem's standard linter, if adding one dependency is acceptable.
3. A dependency-free script in the repo's primary language, as a last resort.

If you are not certain of the current rule syntax for the chosen tool, do at
most 2 web fetches of its official docs — the rule reference page, not blog
posts or tutorials. Do not fetch for a tool you already know cold.
Typical targets: ESLint `no-restricted-imports` / `no-restricted-syntax`,
Biome `noRestrictedImports`, Ruff `TID251` / `flake8-tidy-imports`,
import-linter contracts, dependency-cruiser `forbidden`, `go vet` +
`depguard`, ArchUnit.

## 4. Survey the user — ONE message, then wait

Present the candidates as a numbered list. For each: the rule in one line, the
canonical target, the number of current violations, and a default
(enforce / warn / skip). Group anything with zero current violations under
"cheap to adopt". Ask them to reply with edits only.

Do not write any file before they answer.

## 5. Generate

- Write the rule config for the chosen tool (rules run under the `lint` target).
- Record every rule in `scripts/guardrails/config.json` with `enforcedBy` and `why`.
- Closed sets no linter covers: add an extractor (pure function) and an `INVENTORIES` entry in
  `scripts/guardrails/check.mjs`, then baseline with `node scripts/guardrails/check.mjs --update`.
  Rules with no baseline go in `INVARIANTS`, so a rebase can never launder a violation.
- Add a fixture test for each new extractor or invariant to `scripts/harness.test.mjs`.
- Pre-existing violations go into an explicit ignore list with a TODO, never
  into a weakened rule. Ratchet down later; never fail the build on day one.

## 6. Prove it works

Run the check on HEAD → must exit 0.
Introduce one deliberate violation in a scratch file → must exit non-zero and
name the file, line, and canonical target. Delete the scratch file.
A guardrail that has never been observed failing is not a guardrail.

## 7. Hand back

Report: tool chosen, rules active, violations ignored. AGENTS.md already carries the rule
"never edit a baseline to make guardrails pass; an addition needs --update --approve=<brief-id> —
otherwise report it"; add nothing else.

---

## review mode

Skip steps 3–5. Instead:
1. Run the check. Report current state.
2. Rules that have never fired since adoption → propose removing (noise).
3. Ignore-list entries now fixed → propose deleting the entry (ratchet).
4. Re-run step 2's frequency scan → propose rules for drift that appeared since.
5. Layering and cycle findings: if the repo has a maintainability config (installed by the
   `maintainability` skill), propose them there, because it owns structural architecture rules.
   Guardrails keeps reuse rules (wrapper bypass, competing siblings), closed sets, seals and
   invariants.
6. Ask before changing anything. Same one-message survey format.