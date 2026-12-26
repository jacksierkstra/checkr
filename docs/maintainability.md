# Maintainability rules

Limits and their reasons: `scripts/maintainability/config.json`.

1. **Small units:** one job per function, one module per file; split by responsibility.
2. **Flat control flow:** early returns and lookup tables, not deep nesting or `if` ladders.
3. **One place per concept:** `git grep` before writing a function; extract on the second copy.
4. **Delete what you replace:** callers, tests, config and docs go in the same change.
5. **No dead code:** no unused exports, files, parameters or dependencies, no commented-out code.
6. **Respect the layers:** if a layer rule blocks you, the design is wrong, not the rule.
7. **Deep over shallow:** a small interface over real behaviour; no wrappers that only forward.
8. **Never game the metric:** no inline disables, baseline additions or moves into excluded paths.
