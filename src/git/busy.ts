// A checkout stopped in the middle of git's own work — a merge, a rebase, a cherry-pick, a revert. Twinfork writes into a
// branch (Send back, Merge's final review, a tasks import) and merges into main; doing either under somebody's
// unfinished operation stages its files into that operation or moves the branch under it (a merge into main the keeper did not finish too). The question is asked before anything is touched.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { git, worktrees } from "./index.js";

export type Operation = "merge" | "rebase" | "cherry-pick" | "revert";

/** The files git keeps in a checkout's own git folder while an operation waits there. */
const MARKS: readonly [string, Operation][] = [
  ["rebase-merge", "rebase"],
  ["rebase-apply", "rebase"],
  ["MERGE_HEAD", "merge"],
  ["CHERRY_PICK_HEAD", "cherry-pick"],
  ["REVERT_HEAD", "revert"],
];

/** Where each mark of `dir` would be (one git call). */
async function markPaths(dir: string): Promise<string[]> {
  const out = await git(dir, ["rev-parse", ...MARKS.flatMap(([m]) => ["--git-path", m])]);
  return out.split("\n").map((p) => resolve(dir, p));
}

/** The operation whose mark is there, of `markPaths`' answer; null — none. */
function operationAt(paths: string[]): Operation | null {
  const at = paths.findIndex((p) => existsSync(p));
  return at < 0 ? null : (MARKS[at]?.[1] ?? null);
}

/** The operation the checkout `dir` is in the middle of; null — none. */
export const operationIn = async (dir: string): Promise<Operation | null> =>
  operationAt(await markPaths(dir));

/** The branch a rebase in `dir` will put its result on (`refs/heads/<name>` → name); null — no rebase. */
function rebasing(paths: string[]): string | null {
  for (const p of paths.slice(0, 2)) {
    const file = resolve(p, "head-name");
    if (existsSync(file))
      return readFileSync(file, "utf8")
        .trim()
        .replace(/^refs\/heads\//, "");
  }
  return null;
}

/**
 * The checkout that holds `branch` in the middle of an operation: open on it (a merge, a cherry-pick stopped there), or
 * rebasing it (the folder is detached then, the branch is moved at the end). Null — the branch may be written.
 */
export async function busyOn(
  root: string,
  branch: string,
): Promise<{ path: string; operation: Operation } | null> {
  for (const w of await worktrees(root)) {
    if (w.branch !== undefined && w.branch !== branch) continue;
    const paths = await markPaths(w.path).catch(() => null);
    if (!paths) continue; // a folder gone without prune: nothing runs there
    if (w.branch === branch) {
      const operation = operationAt(paths);
      if (operation) return { path: w.path, operation };
    } else if (rebasing(paths) === branch) {
      return { path: w.path, operation: "rebase" };
    }
  }
  return null;
}
