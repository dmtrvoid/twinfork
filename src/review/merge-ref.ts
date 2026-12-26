// The merge when main is checked out in no folder — the agent works in the only one, on its branch. Main is moved by itself,
// as a commit is put into a branch open nowhere (`commitWithPlumbing`, commit.ts): the merge is worked out without a checkout,
// the review's own files are put back in a temporary index, and the ref moves with a check of its old value. No folder is
// switched, no index and no file of the person is touched.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, mergeTree, resolveSha, runGit, worktrees } from "../git/index.js";
import { identityArgs } from "./commit.js";

const NONE = "0".repeat(40);

/** The `ls-tree`/`ls-files` pathspec of the paths, taken as they are written. */
const literal = (paths: readonly string[]) => paths.map((p) => `:(literal)${p}`);

/** The tree with every path of `drop` as `main` has it: what the branch brought there goes, main's own comes back. */
async function keepingMain(
  root: string,
  tree: string,
  main: string,
  drop: readonly string[],
): Promise<string> {
  const tmp = mkdtempSync(join(tmpdir(), "twinfork-merge-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    await git(root, ["read-tree", tree], { env });
    const { stdout: brought } = await runGit(root, ["ls-files", "-z", "--", ...literal(drop)], {
      env,
    });
    const { stdout: kept } = await runGit(root, [
      "ls-tree",
      "-r",
      "-z",
      "--full-tree",
      main,
      "--",
      ...drop,
    ]);
    const gone = brought
      .split("\0")
      .filter(Boolean)
      .map((path) => `0 ${NONE}\t${path}\0`)
      .join("");
    // `ls-tree`'s own lines are what `--index-info` reads.
    await runGit(root, ["update-index", "-z", "--index-info"], { env, input: gone + kept });
    return await git(root, ["write-tree"], { env });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Main moved to the merge commit, or the project's files the merge conflicts in (`mine` — a path of the review's own). */
export async function mergeIntoRef(
  root: string,
  main: string,
  rev: string,
  message: string,
  drop: readonly string[],
  mine: (path: string) => boolean,
): Promise<{ sha: string } | { conflicts: string[] }> {
  const ref = `refs/heads/${main}`;
  const old = await resolveSha(root, ref);
  const theirs = await resolveSha(root, rev);
  const { tree: merged, conflicts } = await mergeTree(root, old, theirs);
  const code = conflicts.filter((p) => !mine(p));
  if (code.length) return { conflicts: code };
  const tree = await keepingMain(root, merged, old, drop);
  const id = await identityArgs(root);
  const sha = await git(root, [
    ...id,
    ...["commit-tree", tree, "-p", old, "-p", theirs, "-m", message],
  ]);
  // Somebody went to main meanwhile: moving it now would leave their folder behind its own branch.
  const open = (await worktrees(root)).find((w) => w.branch === main);
  if (open) throw new Error(`${main} was checked out in ${open.path} meanwhile`);
  await git(root, ["update-ref", "-m", `merge: ${message}`, ref, sha, old]);
  return { sha };
}
