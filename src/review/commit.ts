// Put files into a branch as one commit, without disturbing whoever works in it. If the branch
// is checked out in a worktree (the agent's), the commit goes through that checkout and takes
// only the named paths — the agent's other staged changes stay staged. Otherwise the commit is
// built with plumbing in a temporary index and the ref is moved with a check of the old value,
// so no checkout is touched.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { busyOn } from "../git/busy.js";
import { fileAt, git, isAncestor, localName, mainRef, runGit, worktrees } from "../git/index.js";
import { HttpError } from "../http-error.js";
import { shellQuote } from "../shell.js";
import { ignoreLocalFiles } from "../state.js";
import { MERGE_REFUSAL } from "../text/review-words.js";
import { IGNORE_PATH, isKeeperFile, isTwinforkOwn, OWN_FILES } from "../twinfork-files.js";

/** `-c user.name/user.email` for a repo that has no identity configured; empty otherwise. */
export async function identityArgs(cwd: string): Promise<string[]> {
  try {
    const { stdout } = await runGit(cwd, ["config", "user.email"]);
    if (stdout.trim()) return [];
  } catch {
    // exit 1: not set
  }
  return ["-c", "user.name=Twinfork", "-c", "user.email=twinfork@localhost"];
}

/** git with extra environment (a temporary index); same runner and error shape as `git()`. */
const gitEnv = (cwd: string, env: Record<string, string>, args: string[]): Promise<string> =>
  git(cwd, args, { env });

/**
 * What goes into a path: the text, null to delete it, or a function of the file as it is at the
 * moment of writing (null — there is none) that returns the text. The function is how a writer
 * joins what somebody else put there since it last looked; functions run in the order of the keys.
 */
export type CommitValue = string | null | ((current: string | null) => string);
export type CommitFiles = Record<string, CommitValue>;

/** The text to write: the value itself, or what the function makes of the file as it is now. */
const textOf = (
  value: string | ((current: string | null) => string),
  current: () => string | null,
) => (typeof value === "function" ? value(current()) : value);

/** Twinfork's own commits are made by Twinfork, not typed by a person: the project's hooks do not run. */
export const COMMIT_ARGS = ["commit", "-q", "--no-verify"];

/**
 * Twinfork puts only the review's own files into a branch (twinfork-files.ts). The rest of `.twinfork/` — the config, the
 * keeper's files — is the main folder's, and anything outside it is the project's: refused here, whoever calls.
 */
const reviewsOwn = (path: string) => {
  const p = normalize(path);
  return isTwinforkOwn(p) && !isKeeperFile(p);
};

export interface Committed {
  sha: string;
  via: "worktree" | "plumbing";
}

const UNTRACKED = "twinfork: local files of .twinfork/ out of git, kept in the folder";

/**
 * The branch has local files of `.twinfork/` in git — the config, committed by an agent's `git add -A` before the folder
 * ignored it: git would take them out of the project's folder on the way to any branch without them, and the project would
 * be set up no more. They leave the branch in a commit of their own; in the folder it is open in they stay, ignored.
 *
 * Not touched: a file main has too (a team shares it there); a branch main has already — it would not be merged any more;
 * one in the middle of a merge or a rebase, left for the next time.
 */
export async function untrackLocalFiles(root: string, branch: string): Promise<void> {
  const main = await mainRef(root).catch(() => undefined);
  if (!main || localName(main) === branch) return;
  const ref = `refs/heads/${branch}`;
  const localIn = async (rev: string) =>
    (
      await git(root, [
        "ls-tree",
        "-r",
        "-z",
        "--name-only",
        "--full-tree",
        rev,
        "--",
        ...OWN_FILES,
      ])
    )
      .split("\0")
      .filter((p) => p && isKeeperFile(p));
  const has = await localIn(ref);
  if (!has.length) return;
  const mains = await localIn(main);
  const local = has.filter((p) => !mains.includes(p));
  // Main's own ignore file cannot be told to ignore them: out of git they would come back with the next `git add -A`.
  if (!local.length || mains.includes(IGNORE_PATH)) return;
  if ((await isAncestor(root, ref, main)) || (await busyOn(root, branch))) return;
  const dir = (await worktrees(root)).find((w) => w.branch === branch)?.path;
  if (dir) {
    ignoreLocalFiles(dir);
    const input = `${local.join("\0")}\0`;
    await runGit(dir, ["update-index", "--force-remove", "-z", "--stdin"], { input });
  }
  await commitWithPlumbing(
    root,
    branch,
    Object.fromEntries(local.map((p) => [p, null])),
    UNTRACKED,
  );
}

export async function commitToBranch(
  root: string,
  branch: string,
  files: CommitFiles,
  message: string,
): Promise<Committed> {
  const paths = Object.keys(files);
  if (!paths.length) throw new Error("commitToBranch: no files");
  const outside = paths.filter((p) => !reviewsOwn(p));
  if (outside.length) {
    throw new Error(
      `commitToBranch: only the review's files in .twinfork/ may be written, not ${outside.join(", ")}`,
    );
  }
  // Somebody's merge, rebase or cherry-pick of the branch waits for them — writing now would stage our files into
  // their merge or move the branch under their rebase. Nothing is written; the refusal says how to go on.
  const busy = await busyOn(root, branch);
  if (busy) {
    throw new HttpError(
      409,
      MERGE_REFUSAL.agentBusy(shellQuote(busy.path), busy.operation, branch),
      "agent-busy",
    );
  }
  await untrackLocalFiles(root, branch);
  const checkout = (await worktrees(root)).find((w) => w.branch === branch);
  return checkout
    ? commitInWorktree(checkout.path, files, message)
    : commitWithPlumbing(root, branch, files, message);
}

async function commitInWorktree(
  dir: string,
  files: CommitFiles,
  message: string,
): Promise<Committed> {
  const paths = Object.keys(files);
  const written: string[] = [];
  for (const [path, content] of Object.entries(files)) {
    if (content === null) {
      await git(dir, ["rm", "-q", "-f", "--ignore-unmatch", "--", path]);
    } else {
      const abs = join(dir, path);
      const text = textOf(content, () => (existsSync(abs) ? readFileSync(abs, "utf8") : null));
      // Whole or not at all: a reader (the agent's `twinfork reply`) never sees half a file.
      writeAtomic(abs, text);
      written.push(path);
    }
  }
  if (written.length) await git(dir, ["add", "-f", "--", ...written]);

  // `commit --only` fails on paths git knows nothing new about: take the ones that changed.
  const changed = await stagedChanges(dir, paths);
  if (changed.length) {
    const id = await identityArgs(dir);
    await git(dir, [...id, ...COMMIT_ARGS, "--only", "-m", message, "--", ...changed]);
  }
  return { sha: await git(dir, ["rev-parse", "HEAD"]), via: "worktree" };
}

/** Which of these paths the index has changed against HEAD. */
async function stagedChanges(dir: string, paths: string[]): Promise<string[]> {
  const out = await git(dir, [
    "diff",
    "--cached",
    "--no-renames", // a deleted file and a new one with the same text are two paths, not a rename
    "--name-only",
    "-z",
    "HEAD",
    "--",
    ...paths,
  ]);
  return out.split("\0").filter(Boolean);
}

async function commitWithPlumbing(
  root: string,
  branch: string,
  files: CommitFiles,
  message: string,
): Promise<Committed> {
  const ref = `refs/heads/${branch}`;
  const old = await git(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
  const tmp = mkdtempSync(join(tmpdir(), "twinfork-commit-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    await gitEnv(root, env, ["read-tree", old]);
    for (const [path, content] of Object.entries(files)) {
      if (content === null) {
        await gitEnv(root, env, ["update-index", "--force-remove", "--", path]);
        continue;
      }
      const blob = join(tmp, "blob");
      const current = typeof content === "function" ? await fileAt(root, old, path) : null;
      writeFileSync(
        blob,
        textOf(content, () => current),
      );
      const sha = await git(root, ["hash-object", "-w", "--no-filters", blob]);
      const mode = await modeInIndex(root, env, path);
      await gitEnv(root, env, ["update-index", "--add", "--cacheinfo", `${mode},${sha},${path}`]);
    }
    const tree = await gitEnv(root, env, ["write-tree"]);
    if (tree === (await git(root, ["rev-parse", `${old}^{tree}`])))
      return { sha: old, via: "plumbing" };
    const id = await identityArgs(root);
    const commit = await git(root, [...id, "commit-tree", tree, "-p", old, "-m", message]);
    await git(root, ["update-ref", ref, commit, old]);
    return { sha: commit, via: "plumbing" };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The mode a path already has in the index (an executable stays executable); else a plain file. */
async function modeInIndex(
  root: string,
  env: Record<string, string>,
  path: string,
): Promise<string> {
  const line = await gitEnv(root, env, ["ls-files", "-s", "--", path]);
  const mode = line.split(" ")[0];
  return mode && /^\d{6}$/.test(mode) ? mode : "100644";
}
