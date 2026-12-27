// Thin wrapper over the git CLI. Twinfork only reads the reviewed repository, except for
// `git worktree add/remove`, whose metadata lives in .git/worktrees, and the
// unreferenced objects of `git merge-tree --write-tree`.

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Serial } from "../serial.js";
import { NO_COMMITS, NOT_IN_A_REPOSITORY } from "../text/entry-words.js";
import { CODE_PATHSPEC } from "../twinfork-files.js";
import type { BranchCommit, CodeSize } from "../types.js";
import { GitError, type RunOptions, runGit, runGitSync } from "./runner.js";

export type { GitResult, RunOptions } from "./runner.js";
export { GitError, runGit, runGitSync } from "./runner.js";

/** Trimmed stdout of a git command; a failure is a `GitError`. */
export async function git(
  cwd: string,
  args: string[],
  o: Pick<RunOptions, "env" | "signal"> = {},
): Promise<string> {
  return (await runGit(cwd, args, o)).stdout.trim();
}

async function tryGit(cwd: string, args: string[]): Promise<string | undefined> {
  try {
    return await git(cwd, args);
  } catch {
    return undefined;
  }
}

export interface RepoInfo {
  /** Main checkout: holds .twinfork/ and the user's .env. */
  mainRoot: string;
  /** Checkout the command was started in; equals mainRoot unless inside a linked worktree. */
  currentRoot: string;
  /** Branch checked out in currentRoot, if any. */
  currentBranch?: string;
  name: string;
}

/** The repository of the folder `cwd`; outside one — the same sentence for every command (`NOT_IN_A_REPOSITORY`). */
export async function repoInfo(cwd: string): Promise<RepoInfo> {
  const currentRoot = await git(cwd, ["rev-parse", "--show-toplevel"]).catch((e: Error) => {
    throw /not a git repository/i.test(e.message) ? new Error(NOT_IN_A_REPOSITORY) : e;
  });
  const commonDir = await git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (basename(commonDir) !== ".git")
    throw new Error(`bare repositories are not supported: ${commonDir}`);
  const mainRoot = dirname(commonDir);
  // `--short` would give `heads/<name>` for a branch that a tag shares its name with: the prefix is cut by hand.
  const head = await tryGit(cwd, ["symbolic-ref", "-q", "HEAD"]);
  const currentBranch = head?.replace(/^refs\/heads\//, "") || undefined;
  return { mainRoot, currentRoot, currentBranch, name: basename(mainRoot) };
}

/** Is there any commit in the repository, on whatever branch? */
export const hasCommits = async (root: string): Promise<boolean> =>
  !!(await tryGit(root, ["rev-list", "-n", "1", "--all"]));

const MAIN_NAMES = ["main", "master", "develop", "trunk"];

/**
 * origin/HEAD, then main, then master; `develop` and `trunk` only when none of those exists, so a
 * repository with a main branch never has its base taken from a side branch of the same name.
 * Returns a ref usable in merge-base.
 */
export async function mainRef(root: string): Promise<string> {
  const originHead = await tryGit(root, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]);
  const names = [originHead?.replace(/^refs\/remotes\/origin\//, ""), ...MAIN_NAMES].filter(
    (n): n is string => !!n,
  );
  for (const n of names) {
    if (await tryGit(root, ["rev-parse", "--verify", "-q", `refs/heads/${n}`])) return n;
    if (await tryGit(root, ["rev-parse", "--verify", "-q", `refs/remotes/origin/${n}`])) {
      return `origin/${n}`;
    }
  }
  if (!(await hasCommits(root))) throw new Error(NO_COMMITS);
  throw new Error("main branch not found (looked for origin/HEAD, main, master, develop, trunk)");
}

/**
 * `mainRef`'s answer by its full name (`refs/heads/main`, `refs/remotes/origin/main`): in a range or a
 * `--no-merged` a short name is read by git's own order, and a tag of the same name wins over a branch.
 */
export async function fullMainRef(root: string): Promise<string> {
  const main = await mainRef(root);
  return (await tryGit(root, ["rev-parse", "--verify", "-q", `refs/heads/${main}`]))
    ? `refs/heads/${main}`
    : `refs/remotes/${main}`;
}

/**
 * How many commits the local branch `branch` has that `main` (a ref `fullMainRef` or `mainRef` gave) has not. The branch
 * is named in full: `release-1` with a tag `release-1` beside it is the tag to git, and the tag has none of its own.
 */
export async function commitsAhead(root: string, main: string, branch: string): Promise<number> {
  return Number(await git(root, ["rev-list", "--count", `${main}..refs/heads/${branch}`]));
}

export async function resolveSha(root: string, ref: string): Promise<string> {
  const sha = await tryGit(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
  if (!sha) throw new Error(`branch or commit not found: ${ref}`);
  return sha;
}

/** The best common ancestor of two commits. */
export const mergeBase = (root: string, a: string, b: string) => git(root, ["merge-base", a, b]);

/** A file's text at a commit (`rev`), trimmed like any `git` output; null — no such file or commit. */
export const fileAt = (root: string, rev: string, path: string): Promise<string | null> =>
  git(root, ["show", `${rev}:${path}`]).catch(() => null);

/** A file's text at the tip of a local branch; null — none there, or no such branch. */
export const fileAtTip = (root: string, branch: string, path: string): Promise<string | null> =>
  fileAt(root, `refs/heads/${branch}`, path);

/**
 * The project's own code: everything but Twinfork's folder (src/twinfork-files.ts). A commit that touches only it (the
 * agent's replies, the review's return, a config) is not new code — no new round, nothing to recheck.
 */
const CODE = ["--", ...CODE_PATHSPEC];

/** A full object name: a commit by it never changes, nor what two of them differ in. */
const OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
/** How many answers of `changedPaths` between two commits are kept. */
const KEPT_DIFFS = 256;
const diffs = new Map<string, Promise<string[]>>();

/**
 * Paths under `pathspec` that differ between two commits. Between two full commit ids the answer
 * is kept: one tick of the keeper asks it for the same commits several times (what the review has
 * not seen, the round's «is it new code», the portal's round).
 */
export async function changedPaths(
  root: string,
  from: string,
  to: string,
  pathspec: string[],
): Promise<string[]> {
  const ask = async () =>
    (await git(root, ["diff", "--name-only", from, to, "--", ...pathspec]))
      .split("\n")
      .filter(Boolean);
  if (!OBJECT_ID.test(from) || !OBJECT_ID.test(to)) return ask();
  const key = JSON.stringify([root, from, to, pathspec]);
  let answer = diffs.get(key);
  if (!answer) {
    answer = ask();
    diffs.set(key, answer);
    // a failed question is asked again next time
    answer.catch(() => diffs.delete(key));
    if (diffs.size > KEPT_DIFFS) diffs.delete(diffs.keys().next().value as string);
  }
  return [...(await answer)];
}

/** Paths of the project's code that differ between two commits. */
export const codeChanges = (root: string, from: string, to: string): Promise<string[]> =>
  changedPaths(root, from, to, CODE.slice(1));

/**
 * «Has the code moved», the one question of whether a new commit is anything to the versions: the keeper's reuse of a
 * pair and the agent's Stop hook ask it here. A commit of only `.twinfork/` (the agent's reasons, scenarios, answers, a
 * config: the versions run by the main folder's) has not.
 */
export const codeMoved = async (root: string, from: string, to: string): Promise<boolean> =>
  from !== to && (await codeChanges(root, from, to)).length > 0;

/** The newest commit in `from..to` that changed code, as «abc1234 «subject»»; else `to` itself. */
export async function newestCodeCommit(root: string, from: string, to: string): Promise<string> {
  const fmt = "--format=%h “%s”";
  const found = await git(root, ["log", "-1", fmt, `${from}..${to}`, ...CODE]).catch(() => "");
  return found || git(root, ["log", "-1", fmt, to]);
}

/** A commit's subject and who made it; both "" — there is none. */
export interface CommitHead {
  subject: string;
  author: string;
}

/** The newest commit of `rev`'s history (that touches `pathspec`): its subject and author. */
export async function headOf(
  root: string,
  rev: string,
  pathspec: readonly string[] = [],
): Promise<CommitHead> {
  const out = await git(root, ["log", "-1", "--format=%s%x1f%an", rev, "--", ...pathspec]);
  const [subject = "", author = ""] = out.split("\x1f");
  return { subject, author };
}

/**
 * The subject of the first commit of `from..to` (merges skipped; one that changes code, else any); "" — there is none.
 * `rev-list`, not `log --reverse -1`: git cuts the count before it reverses.
 */
export async function firstSubject(root: string, from: string, to: string): Promise<string> {
  for (const path of [CODE_PATHSPEC, []]) {
    const shas = (await git(root, ["rev-list", "--no-merges", `${from}..${to}`, "--", ...path]))
      .split("\n")
      .filter(Boolean);
    const first = shas.at(-1);
    if (first) return git(root, ["log", "-1", "--format=%s", first]);
  }
  return "";
}

/** The same of the newest commit that changed code. */
export const codeHead = (root: string, rev: string): Promise<CommitHead> =>
  headOf(root, rev, CODE_PATHSPEC);

/** How much code differs between two commits: files, lines added and removed (none of a binary file). */
export async function codeSize(root: string, from: string, to: string): Promise<CodeSize> {
  const out = await git(root, ["diff", "--no-ext-diff", "--numstat", from, to, ...CODE]);
  const size: CodeSize = { files: 0, added: 0, removed: 0 };
  for (const line of out.split("\n").filter(Boolean)) {
    const [added, removed] = line.split("\t");
    size.files++;
    size.added += Number(added) || 0;
    size.removed += Number(removed) || 0;
  }
  return size;
}

/**
 * The newest `limit` commits of `range` with their subjects, authors and times, and the set of all its commits that change
 * the project's code (outside `.twinfork/`). All reads at once.
 */
async function codeLog(
  root: string,
  range: string[],
  limit: number,
): Promise<{ code: Set<string>; commits: BranchCommit[] }> {
  const [coded, merged, listed] = await Promise.all([
    git(root, ["rev-list", ...range, ...CODE]),
    // By paths git leaves out the whole side of a merge that did not change the tree: its commits are of code all the same.
    git(root, ["rev-list", "--full-history", "--no-merges", ...range, ...CODE]),
    git(root, ["log", `-${limit}`, "--format=%H%x1f%s%x1f%an%x1f%ct", ...range, "--"]),
  ]);
  const code = new Set(`${coded}\n${merged}`.split("\n").filter(Boolean));
  const commits = listed
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha = "", subject = "", author = "", at = "0"] = line.split("\x1f");
      return { sha, subject, author, at: Number(at) * 1000, code: code.has(sha) };
    });
  return { code, commits };
}

/** When the commit was made (ms); undefined — git cannot say. */
export async function committedAt(root: string, sha: string): Promise<number | undefined> {
  const at = Number(await git(root, ["log", "-1", "--format=%ct", sha]).catch(() => ""));
  return at ? at * 1000 : undefined;
}

/** The newest `limit` commits of `tip` that `not` has none of (`main..tip`), newest first. */
export async function branchCommits(
  root: string,
  tip: string,
  not: string,
  limit: number,
): Promise<BranchCommit[]> {
  return (await codeLog(root, [tip, `^${not}`], limit)).commits;
}

/**
 * Commits reachable from `to` and from none of `not`: how many of them change the
 * project's code (outside `.twinfork/`), and the newest `limit` of them with their subjects.
 */
export async function commitsBetween(
  root: string,
  to: string,
  not: string[],
  limit: number,
): Promise<{ count: number; commits: Array<{ sha: string; subject: string; code: boolean }> }> {
  const { code, commits } = await codeLog(root, [to, ...not.map((n) => `^${n}`)], limit);
  return {
    count: code.size,
    commits: commits.map(({ sha, subject, code }) => ({ sha, subject, code })),
  };
}

let version: Promise<number[]> | undefined;
/** The git on this machine is at least `major.minor`. */
export async function gitAtLeast(major: number, minor: number): Promise<boolean> {
  version ??= runGit(process.cwd(), ["--version"]).then(({ stdout }) =>
    (/(\d+)\.(\d+)/.exec(stdout) ?? []).slice(1).map(Number),
  );
  const [a = 0, b = 0] = await version;
  return a > major || (a === major && b >= minor);
}

/**
 * A merge of `theirs` into `ours` worked out by `git merge-tree --write-tree` (git 2.38+) without a checkout: no folder is
 * touched, only unreferenced objects land in the object store (git's gc takes them). `tree` — the result (a conflicted file
 * in it holds git's marks), `conflicts` — the files it conflicts in; [] — the merge is clean.
 */
export async function mergeTree(
  root: string,
  ours: string,
  theirs: string,
): Promise<{ tree: string; conflicts: string[] }> {
  const args = ["merge-tree", "--write-tree", "--name-only", "--no-messages", ours, theirs];
  // Exit 1 is git's «conflicts»: the tree, then the conflicted files (one line per stage).
  const { code, stdout, stderr } = await runGit(root, args, { okCodes: [1] });
  if (code === 0) return { tree: stdout.trim(), conflicts: [] };
  if (!stdout) throw new GitError(args, { code, signal: null, stderr, message: "no output" });
  const [tree = "", ...files] = stdout.split("\n\n")[0]?.split("\n") ?? [];
  return { tree, conflicts: [...new Set(files.filter(Boolean))] };
}

/** The files a merge of `theirs` into `ours` would conflict in; [] — the merge would be clean. */
export const mergeConflicts = async (
  root: string,
  ours: string,
  theirs: string,
): Promise<string[]> => (await mergeTree(root, ours, theirs)).conflicts;

/**
 * The tip of the local branch `branch` (`refs/heads/<branch>`); undefined — there is no such local
 * branch. A pair's branch is always a local one, so this one question answers
 * both «is the branch there» and «where is it» for a tick of the keeper.
 */
export async function branchTip(root: string, branch: string): Promise<string | undefined> {
  return (
    (await tryGit(root, ["rev-parse", "--verify", "-q", `refs/heads/${branch}^{commit}`])) ||
    undefined
  );
}

export async function branchExists(root: string, branch: string): Promise<boolean> {
  return (await branchTip(root, branch)) !== undefined;
}

/**
 * Is `branch` in this repository at all: a local branch, or one only a remote has (`refs/remotes/<remote>/<branch>`).
 * The answer behind `/review/<branch>` of a branch with no review: «not started» when the branch is there, «not found»
 * when it was discarded, merged and deleted, or never was.
 */
export async function branchKnown(root: string, branch: string): Promise<boolean> {
  if (await branchExists(root, branch)) return true;
  const refs = await git(root, ["for-each-ref", "--format=%(refname)", "refs/remotes"]);
  return refs
    .split("\n")
    .some((ref) => /^refs\/remotes\/[^/]+\/(.+)$/.exec(ref)?.[1] === branch && branch !== "HEAD");
}

/**
 * Why `name` — no local branch — cannot be reviewed, and what to do instead: a remote branch is
 * checked out first, a tag or a commit becomes a branch first.
 */
export async function notLocalBranch(root: string, name: string): Promise<string> {
  if (!(await tryGit(root, ["rev-parse", "--verify", "-q", `${name}^{commit}`])))
    return (await hasCommits(root)) ? `branch not found: ${name}` : NO_COMMITS;
  const full = (await tryGit(root, ["rev-parse", "--symbolic-full-name", name])) ?? "";
  const local = /^refs\/heads\/(.+)$/.exec(full)?.[1];
  const remote = /^refs\/remotes\/[^/]+\/(.+)$/.exec(full)?.[1];
  const hint = local
    ? `pass the branch's own name: ${local}`
    : remote && remote !== "HEAD"
      ? `check out the branch first: git switch ${remote}`
      : `make a branch of it first: git switch -c <branch> ${name}`;
  return `“${name}” is not a local branch: only local branches are reviewed; ${hint}`;
}

export async function isAncestor(root: string, a: string, b: string): Promise<boolean> {
  // Exit 1 is «no»; any other failure (a bad ref) was «no» too, and stays so.
  try {
    await runGit(root, ["merge-base", "--is-ancestor", a, b]);
    return true;
  } catch {
    return false;
  }
}

export interface WorktreeEntry {
  path: string;
  head?: string;
  branch?: string;
  locked?: string;
}

export async function worktrees(root: string): Promise<WorktreeEntry[]> {
  const out = await git(root, ["worktree", "list", "--porcelain"]);
  const list: WorktreeEntry[] = [];
  for (const block of out.split(/\n\n+/)) {
    const e: WorktreeEntry = { path: "" };
    for (const line of block.split("\n")) {
      const [key, ...rest] = line.split(" ");
      const value = rest.join(" ");
      if (key === "worktree") e.path = value;
      else if (key === "HEAD") e.head = value;
      else if (key === "branch") e.branch = value.replace(/^refs\/heads\//, "");
      else if (key === "locked") e.locked = value;
    }
    if (e.path) list.push(e);
  }
  return list;
}

/** The lock reason of Twinfork's own worktrees starts so; nothing else is a review's. */
export const OWN_LOCK = "twinfork review";

/** Is it a worktree of a review pair (locked by `addWorktree`), not the person's or an agent's? */
export const isOwnWorktree = (w: WorktreeEntry) => !!w.locked?.startsWith(OWN_LOCK);

/** A branch name of `mainRef`'s answer: `origin/main` → `main`. */
export const localName = (ref: string) => ref.replace(/^origin\//, "");

/**
 * The changes of a repository's worktree entries (`.git/worktrees/<name>`), one at a time: a
 * `worktree add` reads the other entries, and git 2.39 dies on one whose `commondir` another add has
 * made but not yet written («failed to read …/commondir»).
 */
const entries = new Serial();

/**
 * Detached worktree, locked with a reason so it is recognisable in `git worktree list -v`. Cut short
 * (`signal`) in the checkout, git takes the half-made worktree away itself; in a post-checkout hook,
 * the worktree is whole.
 */
export function addWorktree(
  root: string,
  dir: string,
  sha: string,
  reason: string,
  signal?: AbortSignal,
): Promise<void> {
  return entries.run(resolve(root), async () => {
    signal?.throwIfAborted();
    // An entry of this very path whose folder is gone (a pair folder deleted under its worktrees) is
    // dead: git would refuse the path as «missing but already registered».
    if (!existsSync(dir)) await forgetWorktree(root, dir);
    const args = ["worktree", "add", "--detach", "--lock", "--reason", reason, dir, sha];
    await git(root, args, { signal });
  });
}

/**
 * Is `dir` a worktree whose git directory is gone — its `.git` file points at a `<repo>/.git/worktrees/<name>` that
 * does not exist (the repository deleted and cloned again, the entry pruned or removed by hand)? Only «does not
 * exist» in a git directory that can be read says yes: a `.git` that is a folder, is unreadable or says anything else, and a target that cannot be looked
 * at for another reason (permissions), is not proven orphaned.
 */
export function orphanedWorktree(dir: string): boolean {
  try {
    const dotGit = join(dir, ".git");
    if (!lstatSync(dotGit).isFile()) return false;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, "utf8"));
    if (!m?.[1]) return false;
    const entry = resolve(dir, m[1]);
    try {
      lstatSync(entry);
      return false;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
    // «No entry» is proof only when the repository's git directory itself (`<repo>/.git`, two levels above the
    // entry) can be read: a disconnected volume or an unreadable root says nothing about the entry.
    readdirSync(dirname(dirname(entry)));
    return true;
  } catch {
    return false;
  }
}

export function removeWorktree(root: string, dir: string): Promise<void> {
  return entries.run(resolve(root), async () => {
    await tryGit(root, ["worktree", "unlock", dir]);
    if (existsSync(dir)) await tryGit(root, ["worktree", "remove", "--force", "--force", dir]);
    // No `worktree prune`: it would take the entries of any worktree whose folder is gone, the
    // person's included. A folder that is gone while the entry stays is taken away by name.
    await forgetWorktree(root, dir);
  });
}

/** Delete the worktree's own entry (`<common-dir>/worktrees/<name>`) whose `gitdir` file points into `dir`. */
async function forgetWorktree(root: string, dir: string) {
  const common = await tryGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!common) return;
  const entries = join(common, "worktrees");
  if (!existsSync(entries)) return;
  // git records the real path; the folder may be gone, its parents too: resolve the part that is there.
  const target = join(realAsFarAsThere(resolve(dir)), ".git");
  for (const name of readdirSync(entries)) {
    const file = join(entries, name, "gitdir");
    try {
      if (resolve(readFileSync(file, "utf8").trim()) === target) {
        rmSync(join(entries, name), { recursive: true, force: true });
      }
    } catch {
      // not a worktree entry we can read: leave it
    }
  }
}

/** The real path of `abs`: its nearest existing parent resolved, the missing rest kept as written. */
function realAsFarAsThere(abs: string): string {
  const parent = dirname(abs);
  if (existsSync(abs) || parent === abs) return realpathSync(abs);
  return join(realAsFarAsThere(parent), basename(abs));
}

/** Uncommitted entries (tracked changes and untracked files) in a checkout. */
export async function dirtyCount(dir: string): Promise<number> {
  const out = await git(dir, ["status", "--porcelain"]);
  return out ? out.split("\n").length : 0;
}

/**
 * Which of `paths` (relative to the checkout `dir`, slashes forward) git tracks there. Nothing to ask
 * about, or no folder yet: none, and git is not started. A path outside the checkout is not tracked in it.
 */
export function trackedIn(dir: string, paths: string[]): Set<string> {
  const inside = paths.filter((p) => !p.startsWith("../"));
  if (!inside.length || !existsSync(dir)) return new Set();
  const { stdout } = runGitSync(dir, ["--literal-pathspecs", "ls-files", "-z", "--", ...inside]);
  return new Set(stdout.split("\0").filter(Boolean));
}
