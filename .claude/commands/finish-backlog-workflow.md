---
description: Starts the finish-backlog workflow — implements open backlog briefs one by one, each gated by an independent verifier.
allowed-tools: Read, Write, Edit, Glob, Grep, Bash, PowerShell, Agent, Monitor, TaskStop, AskUserQuestion
---

Start `scripts/finish-backlog.workflow.js` (relative to the repo root): `Workflow({ scriptPath: "scripts/finish-backlog.workflow.js" })`.

Pass `args: { skip: ["<id>", ...], maxTasks: <n>, allowDirty: true, approveHarness: ["<id>", ...] }` only when the user asks for it. `allowDirty` lets the run start with uncommitted edits in the worktree; every verification then includes them, and the report says so. `approveHarness` names the `touches_harness: true` briefs the user approved for this run; without it those briefs, and their dependents, are excluded. Never add an id the user did not name.

Resume a previous run (`resumeFromRunId`) only after an interruption: a usage limit, a crash, a cancelled run. Otherwise start fresh: a resume replays every finished agent call from cache, so it repeats a halt, a refusal to start, and the brief selection of the earlier run.

After a halt (`stoppedAt` is set), recover in this order, then start a fresh run:
1. Inspect: read `stoppedAt.failureDetail`, `git status` and `git diff --cached`. A commit-audit halt means HEAD itself needs a look (`git show --name-only HEAD`).
2. Fix the cause, or set the brief's changes aside: `git restore --staged .` to unstage them (the work stays in the worktree), then commit, stash or discard it.
3. Start fresh once the index is empty and the worktree is clean (or the user asks for `allowDirty`).
