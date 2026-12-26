// Line output for CLI scripts, so a lint rule can ban `console.*` without exceptions here.
export const print = (line = "") => process.stdout.write(`${line}\n`);
export const printErr = (line = "") => process.stderr.write(`${line}\n`);
