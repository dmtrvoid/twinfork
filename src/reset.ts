// `twinfork reset`: a repository as if Twinfork had never run in it. This module knows where the traces are and deletes
// them; the processes (reviews, keeper) are stopped by the command before it (src/commands.ts) — a live keeper would
// write `.twinfork/state/` again.
//
// `clean` archives the person's decisions, this deletes them: `traces` first says what is there, the person agrees, then
// `wipe`. What git holds stays: no commit is made or rewritten, and in the other worktrees — agents work there — only the
// files git does not track go. What stays is said (`leftBehind`): a branch that has its review committed opens with it again.
import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { AGENTS_BLOCK } from "./adapters/agents-block.js";
import { git, isOwnWorktree, type RepoInfo, runGit, worktrees } from "./git/index.js";
import { sweepOrphans } from "./pairs/orphans.js";
import { repoCacheDir, stateDir, twinforkDir } from "./state.js";

const FOLDER = ".twinfork";

export interface Traces {
  /** `.twinfork/` of the main folder; null — there is none. */
  folder: string | null;
  /** How many files of it git tracks: after the reset `git status` shows them deleted. */
  tracked: number;
  /** The other worktrees with files in `.twinfork/` that git does not track: paths relative to the worktree. */
  elsewhere: Array<{ root: string; files: string[] }>;
  /** The repository's folder in the cache (worktrees, Postgres data, logs of its reviews); null — there is none. */
  cache: string | null;
}

const paths = (out: string) => out.split("\0").filter(Boolean);

/** Every trace a reset deletes, read only. */
export async function traces({ mainRoot, name }: RepoInfo): Promise<Traces> {
  const folder = twinforkDir(mainRoot);
  const cache = repoCacheDir(mainRoot, name);
  const elsewhere: Traces["elsewhere"] = [];
  for (const w of await worktrees(mainRoot)) {
    // Twinfork's own worktrees go with the cache; a worktree whose folder is gone has nothing in it.
    if (isOwnWorktree(w) || !existsSync(join(w.path, FOLDER))) continue;
    if (twinforkDir(w.path) === folder) continue;
    // No exclude rules: the ignored files are listed too.
    const files = paths(await git(w.path, ["ls-files", "--others", "-z", "--", FOLDER]));
    if (files.length) elsewhere.push({ root: w.path, files });
  }
  return {
    folder: existsSync(folder) ? folder : null,
    tracked: paths(await git(mainRoot, ["ls-files", "-z", "--", FOLDER])).length,
    elsewhere,
    cache: existsSync(cache) ? cache : null,
  };
}

export const nothingIn = (t: Traces): boolean => !t.folder && !t.cache && !t.elsewhere.length;

/** Delete the folders left empty from `dir` up to `.twinfork` itself. */
function dropEmpty(root: string, dir: string) {
  for (let d = dir; d !== "." && d !== "/"; d = dirname(d)) {
    try {
      rmdirSync(join(root, d));
    } catch {
      return; // not empty: a file git tracks is there
    }
  }
}

/** Delete the traces. The keeper and the services of the reviews are stopped already. */
export async function wipe({ mainRoot, name }: RepoInfo, t: Traces): Promise<void> {
  // The state first: with no pair known, every pair folder is an orphan — swept with its Postgres and its git worktrees,
  // the one whose state file did not parse as well.
  rmSync(stateDir(mainRoot), { recursive: true, force: true });
  await sweepOrphans(mainRoot, name);
  rmSync(repoCacheDir(mainRoot, name), { recursive: true, force: true });
  for (const { root, files } of t.elsewhere) {
    for (const f of files) rmSync(join(root, f), { force: true });
    for (const d of new Set(files.map((f) => dirname(f)))) dropEmpty(root, d);
  }
  rmSync(twinforkDir(mainRoot), { recursive: true, force: true });
}

export interface LeftBehind {
  /** The local branches whose last commit has `.twinfork/`. */
  branches: string[];
  /** The files at the top of the repository that hold the pasted block for the agent. */
  pasted: string[];
}

const BLOCK_TITLE = AGENTS_BLOCK.slice(0, AGENTS_BLOCK.indexOf("\n"));

/** What a reset does not touch, for the person to know: commits and the project's own files. */
export async function leftBehind(mainRoot: string): Promise<LeftBehind> {
  const names = (await git(mainRoot, ["for-each-ref", "--format=%(refname)", "refs/heads"]))
    .split("\n")
    .filter(Boolean);
  const { stdout } = await runGit(mainRoot, ["cat-file", "--batch-check"], {
    input: names.map((n) => `${n}:${FOLDER}\n`).join(""),
  });
  const answers = stdout.split("\n");
  return {
    branches: names
      .filter((_, i) => / tree \d+$/.test(answers[i] ?? ""))
      .map((n) => n.replace(/^refs\/heads\//, "")),
    pasted: readdirSync(mainRoot).filter((f) => {
      if (!/^(AGENTS|CLAUDE)(\.local)?\.md$/i.test(f)) return false;
      try {
        return readFileSync(join(mainRoot, f), "utf8").includes(BLOCK_TITLE);
      } catch {
        return false; // a folder, or not readable
      }
    }),
  };
}
