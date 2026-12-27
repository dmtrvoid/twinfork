// Where a branch began when it began on work main does not have yet: a new request made on a branch of its own, off the
// branch it goes on from (`twinfork branch <name>`, src/new-branch.ts). Its review is compared with that commit, not with main:
// against main the earlier branch's work would all be in its list again. Kept in the main folder, a file per branch
// (`.twinfork/state/starts/`): the project's git is not written to.
//
// `baseOf` is the one place that says what a branch is compared with. A remembered start counts only while git agrees:
// the branch still stands on it (it was not rebased or made anew elsewhere), and main has neither that commit (the earlier
// work was merged: the merge-base is the same commit by itself) nor been taken into the branch since (a diff from the start would
// then hold main's own changes). Otherwise the base is the merge-base with main: more in the list, never less.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { branchFolder } from "./branch-state.js";
import { writeAtomic } from "./fs-atomic.js";
import { isAncestor, mainRef, mergeBase } from "./git/index.js";
import { ensureTwinforkDir, stateDir } from "./state.js";
import type { BranchStart } from "./types.js";

const fileOf = (root: string, branch: string): string =>
  join(stateDir(root, "starts"), `${branchFolder(branch)}.json`);

export function rememberStart(root: string, branch: string, start: BranchStart): void {
  ensureTwinforkDir(root);
  writeAtomic(fileOf(root, branch), `${JSON.stringify(start)}\n`);
}

/** From now on the branch is compared with main. True — it was not. */
export function forgetStart(root: string, branch: string): boolean {
  const had = readStart(root, branch) !== undefined;
  rmSync(fileOf(root, branch), { force: true });
  return had;
}

function readStart(root: string, branch: string): BranchStart | undefined {
  try {
    const { from, sha, at } = JSON.parse(readFileSync(fileOf(root, branch), "utf8"));
    return typeof from === "string" && /^[0-9a-f]{40,64}$/.test(sha) && typeof at === "number"
      ? { from, sha, at }
      : undefined;
  } catch {
    return undefined; // none, or a file nobody of ours wrote
  }
}

/** The start `branch` at `tip` is compared with; undefined — it is compared with main. */
export async function startOf(
  root: string,
  branch: string,
  tip: string,
  main: string,
): Promise<BranchStart | undefined> {
  const start = readStart(root, branch);
  if (!start || !(await isAncestor(root, start.sha, tip))) return undefined;
  if (await isAncestor(root, start.sha, main)) return undefined;
  const forked = await mergeBase(root, main, tip).catch(() => undefined);
  return forked && (await isAncestor(root, forked, start.sha)) ? start : undefined;
}

/**
 * Rule 4: a branch's base is its merge-base with main, not main's current tip — or its own start, when it began on work
 * main does not have. `main` — the ref `mainRef` found, when the caller has it already.
 */
export async function baseOf(
  root: string,
  branch: string,
  tip: string,
  main?: string,
): Promise<string> {
  const against = main ?? (await mainRef(root));
  return (await startOf(root, branch, tip, against))?.sha ?? mergeBase(root, against, tip);
}
