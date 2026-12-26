// The work of a review that is not committed yet: what of it the branch lacks, and that work committed by Twinfork on the
// person's word («Commit it myself»). The commit takes the code as the review showed it — the snapshot's, not the folder's:
// what was edited after it stays in the folder, not committed — and the agent's own files of the branch with it. No file of the
// folder is written.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { whereOpen } from "../git/branches.js";
import { busyOn } from "../git/busy.js";
import { codeChanges, git, resolveSha, runGit } from "../git/index.js";
import { agentPathsIn, isSnapshot } from "../git/snapshot.js";
import { HttpError } from "../http-error.js";
import { shellQuote } from "../shell.js";
import { COMMIT_WORK, MERGE_REFUSAL } from "../text/review-words.js";
import { AGENT_FILES, CODE_PATHSPEC } from "../twinfork-files.js";
import { identityArgs } from "./commit.js";

/** Every path that differs, a renamed file under both its names: a commit takes the old one away too. */
const pathsOf = async (root: string, from: string, to: string, of: readonly string[]) =>
  (await git(root, ["diff-tree", "-r", "-z", "--no-renames", "--name-only", from, to, "--", ...of]))
    .split("\0")
    .filter(Boolean);

/**
 * The files of the snapshot `snapshot` the commit `rev` does not have: the work not committed. Empty when nothing is left,
 * and when `rev` has code of its own the review did not look at — a new commit, not work left out.
 */
export async function leftOut(root: string, snapshot: string, rev: string): Promise<string[]> {
  const differ = await pathsOf(root, rev, snapshot, CODE_PATHSPEC);
  if (!differ.length) return [];
  // Where `rev` stands as the commit under the snapshot, the review saw more than is committed; anywhere else `rev` moved on.
  const moved = new Set(await pathsOf(root, `${snapshot}^`, rev, CODE_PATHSPEC));
  return differ.some((p) => moved.has(p)) ? [] : differ;
}

/**
 * Does `rev` have code the review on `at` did not show? The snapshot's own work committed since is none of it, all of it or
 * all but a file left behind.
 */
export const newCode = async (root: string, at: string, rev: string): Promise<boolean> =>
  (await codeChanges(root, at, rev)).length > 0 &&
  !((await isSnapshot(root, at)) && (await leftOut(root, at, rev)).length);

/** `git diff-tree`'s raw lines from `rev` to `tree` of these paths, as `update-index --index-info` takes them. */
async function entriesOf(root: string, rev: string, tree: string, paths: ReadonlySet<string>) {
  const { stdout } = await runGit(root, ["diff-tree", "-r", "-z", "--no-renames", rev, tree]);
  const raw = stdout.toString().split("\0");
  let out = "";
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [, mode, , sha] = (raw[i] ?? "").replace(/^:/, "").split(" ");
    const path = raw[i + 1] ?? "";
    // A deleted file is mode 000000 there, and mode 0 to the index.
    if (paths.has(path)) out += `${mode === "000000" ? "0" : mode} ${sha}\t${path}\0`;
  }
  return out;
}

/**
 * Commit into `branch` what the review of `snapshot` showed and the branch does not have, as one commit by the person's git
 * identity; the project's commit hooks do not run (as for every commit Twinfork makes). Refused before anything is touched:
 * the branch open nowhere, or its folder in the middle of git's own operation. The commit made.
 */
export async function commitWork(
  root: string,
  branch: string,
  snapshot: string,
  message: string,
): Promise<string> {
  const ref = `refs/heads/${branch}`;
  const busy = await busyOn(root, branch);
  if (busy) {
    const why = MERGE_REFUSAL.agentBusy(shellQuote(busy.path), busy.operation, branch);
    throw new HttpError(409, why, "agent-busy");
  }
  const dir = (await whereOpen(root, branch))?.path;
  if (!dir) throw new HttpError(409, COMMIT_WORK.notOpen(branch), "new-commit");
  const old = await resolveSha(root, ref);
  const left = await leftOut(root, snapshot, old);
  if (!left.length) throw new HttpError(409, COMMIT_WORK.movedOn, "new-commit");
  const work = await entriesOf(root, old, snapshot, new Set(left));

  const tmp = mkdtempSync(join(tmpdir(), "twinfork-commit-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    await git(dir, ["read-tree", old], { env });
    await runGit(dir, ["update-index", "-z", "--index-info"], { env, input: work });
    const told = await agentPathsIn(dir);
    if (told.length) await git(dir, ["add", "-A", "--", ...told], { env });
    const tree = await git(dir, ["write-tree"], { env });
    const id = await identityArgs(dir);
    const sha = await git(dir, [...id, "commit-tree", tree, "-p", old, "-m", message]);
    // The folder's own index takes the committed paths first, then the branch moves: stopped between the two, the work is
    // only staged. Whatever else is staged there stays as it is.
    const all = new Set([...left, ...(await pathsOf(root, old, sha, AGENT_FILES))]);
    const input = await entriesOf(root, old, sha, all);
    await runGit(dir, ["update-index", "-z", "--index-info"], { input });
    await git(dir, ["update-ref", "-m", `commit: ${message.split("\n")[0]}`, "HEAD", sha, old]);
    return sha;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
