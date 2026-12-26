// Architecture rules for the ratchet (scripts/maintainability/ratchet.mjs).
// maintainability-version: 1.0.0 (maintainability skill). Structural rules only (cycles, layers,
// import direction); reuse rules (wrapper bypass, competing modules) belong to the guardrails
// harness when one is installed.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Cycles make every change in the loop touch the whole loop.",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-test-imports-in-src",
      severity: "error",
      comment: "Production code never imports test code.",
      from: { pathNot: "\\.(test|spec)\\.[cm]?[jt]sx?$" },
      to: { path: "\\.(test|spec)\\.[cm]?[jt]sx?$" },
    },
    // Layers, one way only: core -> validator -> xsd -> xml -> types.
    {
      name: "types-import-nothing",
      severity: "error",
      comment: "Shared types are the bottom layer.",
      from: { path: "^src/lib/types/" },
      to: { path: "^src/", pathNot: "^src/lib/types/" },
    },
    {
      name: "xml-only-to-types",
      severity: "error",
      comment: "The XML parser knows nothing about schemas or validation.",
      from: { path: "^src/lib/xml/", pathNot: "\\.test\\.ts$" },
      to: { path: "^src/", pathNot: "^src/lib/(xml|types)/" },
    },
    {
      name: "xsd-not-to-validator",
      severity: "error",
      comment: "Schema parsing never depends on validation.",
      from: { path: "^src/lib/xsd/", pathNot: "\\.test\\.ts$" },
      to: { path: "^src/", pathNot: "^src/lib/(xsd|xml|types)/" },
    },
    {
      name: "validator-not-to-core",
      severity: "error",
      comment: "Checkr wires the validator, never the reverse.",
      from: { path: "^src/lib/validator/", pathNot: "\\.test\\.ts$" },
      to: { path: "^src/", pathNot: "^src/lib/(validator|xsd|xml|types)/" },
    },
    {
      name: "xmldom-only-in-xml-parser",
      severity: "error",
      comment: "Everything else uses the global DOM types (ADR-017).",
      from: { path: "^src/", pathNot: "^src/lib/xml/parser\\.ts$" },
      to: { path: "@xmldom/xmldom" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.build.json" },
  },
};
