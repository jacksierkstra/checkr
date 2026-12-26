---
description: Whole-repo drift audit. ADRs are the source of truth; finds code, config and docs that contradict them or outlived a superseded decision. Writes briefs, never fixes.
argument-hint: "[ADR id or path, default: all ADRs]"
allowed-tools: Read, Grep, Glob, Write, Bash(git log:*), Bash(git blame:*), Bash(git show:*), Bash(git grep:*), Bash(git ls-files:*)
---

# /drift-audit

Scope: $ARGUMENTS (if empty: every ADR in `docs/adr/`).

`/docs-cleanup` fixes prose against code, one change at a time. This command looks at the whole
picture: decisions against everything built since. It runs on demand: after an ADR is superseded, before
a release, or when the codebase "feels" inconsistent.

## Rules

1. Truth order: accepted ADRs > root and nested `AGENTS.md` > code and config > other prose.
   A `superseded` or `deprecated` ADR is truth for nothing; whatever it alone justifies is a
   remnant.
2. **Never edit code, config, docs or ADRs.** The only files you write are new briefs in
   `docs/backlog/active/` and their ledger rows. A finding with no brief is lost.
3. Evidence or silence: every finding cites `file:line` and the ADR it violates. No evidence, no
   finding.
4. One brief per coherent removal or fix, not one per file. Cap: 10 briefs per run. Rank the rest
   in the report.

## Steps

1. **Load decisions.** Read every ADR in scope: id, status, the decision in one line, and its
   `Scope:` line (paths/globs) if it has one. For a superseded ADR, also read the one that
   replaced it.
2. **Locate each decision's code.** Use the first source that works:
   - `Scope:` paths/globs, when present;
   - briefs that name the ADR (`git grep -n "ADR-NNNN" docs/backlog/`), and from their
     Decision/Outcome, the paths they built (`git log --name-only` on the brief's commits);
   - `git log -S"<key identifier>"` and `git grep` for the terms the ADR names (libraries,
     modules, endpoints, table names).
   Budget: 6 searches per ADR. If still nothing, report "could not locate" and move on. Don't
   guess.
3. **Find drift.** Classify each finding:
   - `remnant`: code, config, dependency, flag, test or doc that exists only for a superseded or
     deprecated decision.
   - `contradiction`: live code doing what an accepted ADR rules out.
   - `half-migration`: old and new approach both alive after an ADR chose one.
   - `orphan`: a module, export or file nothing reaches. Report it only when it traces to a
     decision. Pure dead code belongs to the maintainability ratchet.
   - `undocumented-decision`: a hard-to-reverse pattern used across the code with no ADR. Report
     it; don't write an ADR.
   - `stale-adr`: an accepted ADR that the code has clearly moved past. Ask a human whether to
     supersede it. Never decide it yourself.
4. **Check the trail.** For each `remnant` and `half-migration`, check whether an open brief
   already covers it (grep the ADR id and the paths in `docs/backlog/active/`). If one does, link
   it instead of writing a new one.
5. **Write briefs.** For each untracked `remnant`, `contradiction` and `half-migration`, copy
   `docs/backlog/TEMPLATE.md`, take the next free id, set `status: todo`, and write:
   - Context: the ADR id(s) (`ADR-NNNN`, so the guardrail sees the removal is tracked) and the
     evidence.
   - Deliver: what to delete or change, as paths.
   - Acceptance Criteria: observable, e.g. "`git grep <identifier>` returns nothing outside
     `docs/adr/`".
   - Verification: runnable commands.
   Add the ledger row in the same change.

## Output

| ADR | Class | Evidence (`file:line`) | Brief |
|---|---|---|---|

Then:
- **Needs human**: `stale-adr` and `undocumented-decision` items, each with the question to
  answer.
- **Could not locate**: ADRs whose code you could not find. Suggest a `Scope:` line for each.
- **Over cap**: findings ranked beyond the 10-brief cap.

Do not commit. Leave the new briefs in the working tree.
