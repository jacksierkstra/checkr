---
description: Shrink and reconcile prose. Code and guardrails are the source of truth.
argument-hint: "[path or glob, default: all docs]"
allowed-tools: Read, Grep, Glob, Edit, Bash(git log:*), Bash(git blame:*), Bash(git show:*), Bash(git diff:*), Bash(wc:*)
---

# /docs-cleanup

Scope: $ARGUMENTS (if empty: README*, docs/**, *.md, AGENTS.md, CLAUDE.md, code comments and docstrings).

Never in scope, whatever the argument: generated files (listed under "Generated files" in
AGENTS.md), backlog briefs and the ledger (`docs/backlog/` — briefs record what was true when
written), ADRs, `docs/DRAFTS.md`, `.scratch/`, and archives.

## Rules

1. Truth order: guardrails (tests, types, schemas, linters, CI) > code and config > prose.
   Prose that contradicts the first two is false.
2. Edit prose only. Never code, tests, or config.
3. Goal is less prose. Default action is delete. Every sentence must earn its place.

## Steps

1. **Extract claims.** List verifiable claims per doc: commands, paths, flags, env
   vars, API shapes, defaults, versions, behaviours, setup steps.
2. **Verify.** Check each against code and guardrails. Cite `file:line`. No
   evidence either way: `unverifiable`.
3. **Find the reason.** For each contradicted claim: `git blame` and `git log -S`
   on prose and related code. Read commits, PRs, issues, ADRs. Why was it
   written, what changed since?
4. **Classify.**
   - `stale`: code changed later, doc did not. Old behaviour not wanted.
   - `never-true`: wrong from the start.
   - `aspirational`: planned or unfinished work.
   - `intent`: a requirement or contract (security, compliance, public API, SLA,
     data handling) the code does not meet. Code may be the bug.
   - `unclear`: history does not explain it.
5. **Act on contradictions.**
   - `stale`, `never-true`: fix to match code, or delete.
   - `aspirational`: delete, list as candidate issue.
   - `intent`, `unclear`, `unverifiable`: do NOT edit. Escalate.
6. **Reduce.** Apply to all remaining prose:
   - Delete what the code already says: restated signatures, obvious comments,
     file listings, generated-looking API tables. Link to the source instead.
   - Delete history, changelogs in docs, rationale already in commits or ADRs,
     marketing, greetings, filler, hedging.
   - One fact, one place. Merge duplicates into the doc closest to the code, link from the rest.
   - Merge or delete docs left under ~10 lines. Delete empty sections and dead links.
   - Rewrite what remains: imperative, short sentences, commands over description,
     tables over paragraphs, no adjectives.
7. **Disambiguate.**
   - One term per concept, repo-wide. Use the identifier from the code.
   - Replace vague words ("should", "usually", "recent", "some", "etc.") with the
     exact value, condition, or version from code. If none exists, delete the sentence.
   - Two docs disagree, code settles it: fix both. Code does not settle it: escalate.
   - Every command and path must be copy-paste runnable.

## Output

Make the edits, then print:

| Doc:line | Claim | Code evidence | Reason found | Class | Action |
|---|---|---|---|---|---|

Then:
- **Reduction**: lines before and after per file, total, files deleted.
- **Needs human**: item, the question to answer, who last touched it.
- **Candidate issues**: aspirational items removed.
- **Missing guardrails**: claims a test or check should enforce instead of prose.
- **For `/drift-audit`**: prose that points at a decision the code has abandoned, or code that
  contradicts an ADR. This command only edits prose; the drift audit traces decisions.

Do not commit. Leave changes in the working tree.