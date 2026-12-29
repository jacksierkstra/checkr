// The two builds of checkr that are compared: the working copy, and a commit.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

async function run(cmd, args, cwd) {
  try {
    return (await execute(cmd, args, { cwd, maxBuffer: 1 << 26 })).stdout.trim();
  } catch (error) {
    throw new Error(`${path.basename(cmd)} ${args[0]} failed: ${(error.stderr || error.stdout || error.message).trim()}`);
  }
}

const tspc = (root, cwd) => run(process.execPath, [path.join(root, "node_modules/ts-patch/bin/tspc.js"), "-p", "tsconfig.build.json"], cwd);

/** Builds the working copy and returns its entry point. */
export async function buildWorkingCopy(root) {
  await tspc(root, root);
  return path.join(root, "dist/index.js");
}

/** The commit that `ref` names. */
export async function resolveCommit(root, ref) {
  try {
    return await run("git", ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], root);
  } catch {
    throw new Error(`"${ref}" is not a commit, tag or branch here.`);
  }
}

/**
 * Builds a commit, unless `dir` has it already, and returns its entry point. `dir` must be inside `root`: Node.js and
 * TypeScript then find the installed packages.
 */
export async function buildCommit(root, dir, commit) {
  const target = path.join(dir, commit);
  if (!existsSync(target)) {
    mkdirSync(dir, { recursive: true });
    const temp = mkdtempSync(path.join(dir, "building-"));
    try {
      const archive = path.join(temp, "source.tar");
      await run("git", ["archive", "--output", archive, commit, "src", "tsconfig.json", "tsconfig.build.json"], root);
      await run("tar", ["-xf", archive, "-C", temp], root);
      await tspc(root, temp);
      renameSync(path.join(temp, "dist"), target);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  return path.join(target, "index.js");
}
