# Backlog — how briefs work

Tracker for build work. Decisions live in AGENTS.md and the canonical docs (ADRs), not here.

## Layout

- `docs/backlog/legacy/` — the closed pre-harness tracker, kept as history. Do not read it for normal tasks, add to it or edit it.
- `docs/backlog/LEDGER.md` — one row per brief: id, title, status, priority. Rows stay after a brief closes.
- `docs/backlog/TEMPLATE.md` — copy it to start a brief.
- `docs/backlog/active/` — briefs with status `todo`, `in_progress` or `blocked`, as `CK-<NNN>-<slug>.md`.
- `docs/backlog/archive/` — terminal briefs (`done`, `dropped`), moved here so scanning active work stays cheap.

Ids are `CK-NNN`, never reused. Priority `P1`–`P3`. Optional frontmatter `touches_harness: true`
marks a brief whose purpose is to change what grades briefs (checks, their config, tests); the batch
workflow runs it only when the owner approves it for that run. A brief that fixes a baselined
maintainability finding needs it too, because `--shrink` rewrites `scripts/maintainability/baseline.json`.

`## Verification` holds backticked commands only, one per bullet (`` - `node scripts/agent-check.mjs auto` ``):
the batch workflow runs each from the committed brief and halts on a bullet that is not one.

## Rules

- `Verification` is written **before** implementation, as runnable commands.
- `Decision/Outcome` is written **after**, and is the **only** part of a completed brief a future task reads. Completed acceptance criteria are not active requirements.
- `Must Follow` / `Do Not` carry task-specific constraints only. Restating global rules from root `AGENTS.md` is forbidden.
- **Planning limit**: before producing a plan, read no more than the task file, one dependency brief, and three docs. Exceeding it requires stating why first.
- Briefs are **not architecture authority**. They cannot override root `AGENTS.md` or canonical docs; a conflict means stop and report.
- Briefs carry tasks, not findings. Research notes go in docs/research/ (create it with the first note) and a brief links them from `required_context`.
- Ledger row and brief frontmatter `status` change together. A terminal brief moves from `active/` to `archive/` in the same change (a plain move, so the batch workflow's staging audit sees both sides).
- `status: done` requires non-empty `Decision/Outcome` and `Verification`.

Enforced by `node scripts/validate-tasks.mjs` (report mode; `--strict --all` to gate), run as the `tasks` target of `scripts/agent-check.mjs`.

## Batch runs

`/finish-backlog-workflow` runs `scripts/finish-backlog.workflow.js`. Its law: the implementing agent
never verifies its own work and never commits; an independent verifier runs `auto --require-scope`,
and the script — not an agent — gates each commit on exit code 0 plus `AGENT_CHECK_PASS`. A cleanup
agent removes what each brief left behind before the docs pass.

## Decisions

Superseding an ADR (`status: superseded by ADR-NNNN`) requires a brief that names the old ADR and
removes its remnants. `guardrails` fails until one exists. `/drift-audit` checks every ADR against
code and docs and writes briefs for remnants, contradictions and half-migrations.
