/** What starts a path in the `xpath` of a selector or field that also selects below the children. */
export const DESCENDANTS = /^\.\s*\/\//;

/** Axis, prefix and local name of one step: `a`, `p:a`, `*`, `p:*`, `@a`, `child::a`, `attribute::a`. */
export const IDENTITY_STEP =
  /^(?:(@|child\s*::|attribute\s*::)\s*)?(?:([^\s:/@*()[\]]+):)?([^\s:/@*()[\]]+|\*)$/;
