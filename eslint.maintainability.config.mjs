// Maintainability metrics for the ratchet (scripts/maintainability/ratchet.mjs), kept apart from
// the repo's normal lint so `lint` stays green on legacy code while the ratchet blocks new
// violations. The ratchet runs it with --no-inline-config: a disable comment cannot hide a metric.
// maintainability-version: 1.0.0 (maintainability skill). Limits are recorded with their `why`
// in scripts/maintainability/config.json — change both together.
import base from "./eslint.config.js";
import sonarjs from "eslint-plugin-sonarjs";

export default [
  ...[base].flat(),
  {
    plugins: { sonarjs },
    rules: {
      "sonarjs/cognitive-complexity": ["error", 15],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
      "max-params": ["error", 4],
      "max-depth": ["error", 4],
    },
  },
  {
    // Tests and generated code are measured by different standards; list them here, not inline.
    files: ["**/*.test.*", "**/*.spec.*"],
    rules: { "max-lines-per-function": "off", "max-lines": "off" },
  },
];
