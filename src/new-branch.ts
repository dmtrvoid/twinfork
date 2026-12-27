// `twinfork branch <name>`: a new request on a branch of its own, begun on what the folder has now. The start is remembered
// (branch-start.ts), so its review shows the new work alone; what the earlier branch's review left in git (its answers, reasons,
// scenarios) does not go along — they speak of code this branch did not change. With no name: what the branch already has
// and the question to put to the person. `--whole` takes the start back: the branch is compared with main.
import { existsSync } from "node:fs";
import { forgetStart, rememberStart, startOf } from "./branch-start.js";
import {
  branchCommits,
  branchExists,
  branchTip,
  git,
  isAncestor,
  localName,
  mainRef,
  repoInfo,
} from "./git/index.js";
import { workOf } from "./git/snapshot.js";
import { commitToBranch } from "./review/commit.js";
import { configPath } from "./state.js";
import { type EarlierWork, NAMED, NEW_BRANCH } from "./text/new-branch-words.js";
import { isKeeperFile, OWN_FILES } from "./twinfork-files.js";

/** Commits read to count a branch's own: past it the count is of these. */
const READ = 500;

/** The work `branch`, open in `dir`, has over main (or over where it began); null — none. */
export async function earlierWork(
  root: string,
  branch: string,
  dir: string,
): Promise<Omit<EarlierWork, "accepted"> | null> {
  const main = await mainRef(root);
  const tip = await branchTip(root, branch);
  if (!tip || branch === localName(main)) return null;
  const since = (await startOf(root, branch, tip, main))?.sha ?? main;
  // Newest first: the task is stated by the first ones.
  const code = (await branchCommits(root, tip, since, READ)).filter((c) => c.code).reverse();
  if (!code.length && !(await workOf(dir))) return null;
  return {
    branch,
    main: localName(main),
    commits: code.length,
    ...(code[0] ? { since: code[0].at } : {}),
    subjects: code.slice(0, NAMED).map((c) => c.subject),
  };
}

/** The review's files of `.twinfork/` a commit has: what a branch says of itself. */
async function reviewFilesIn(root: string, rev: string): Promise<string[]> {
  const out = await git(root, ["ls-tree", "-r", "-z", "--name-only", rev, "--", ...OWN_FILES]);
  return out.split("\0").filter((p) => p && !isKeeperFile(p));
}

/** Those of them the folder has otherwise than its commit. */
async function reviewFilesChanged(dir: string): Promise<string[]> {
  const out = await git(dir, [
    "status",
    "--porcelain",
    "-z",
    "--no-renames",
    "--untracked-files=all",
    "--",
    ...OWN_FILES,
  ]);
  return out
    .split("\0")
    .map((entry) => entry.slice(3))
    .filter((p) => p && !isKeeperFile(p));
}

/** Begin `name` on what the folder of `cwd` has; the lines to print. Refused — it throws, and nothing was changed. */
export async function beginBranch(
  cwd: string,
  name: string,
  { carry = false, now = Date.now() }: { carry?: boolean; now?: number } = {},
): Promise<string[]> {
  const { mainRoot: root, currentRoot: dir, currentBranch: from, name: repo } = await repoInfo(cwd);
  if (!existsSync(configPath(root))) throw new Error(NEW_BRANCH.notSetUp(repo));
  if (!from) throw new Error(NEW_BRANCH.detached);
  if (await branchExists(root, name)) throw new Error(NEW_BRANCH.exists(name));
  const main = await mainRef(root);
  if (from === localName(main)) {
    await git(dir, ["switch", "-q", "--no-track", "-c", name]);
    return [NEW_BRANCH.begunOnMain(name, localName(main))];
  }
  const own = await reviewFilesChanged(dir);
  if (own.length) throw new Error(NEW_BRANCH.looseReview(from, own));
  const loose = carry ? undefined : await workOf(dir);
  if (loose) throw new Error(NEW_BRANCH.loose(from, loose.files));

  const sha = await git(dir, ["rev-parse", "HEAD"]);
  await git(dir, ["switch", "-q", "--no-track", "-c", name]);
  // Before the commit under it: a branch with no start would show all of the earlier work.
  rememberStart(root, name, { from, sha, at: now });
  const old = await reviewFilesIn(root, sha);
  if (old.length) {
    const gone = Object.fromEntries(old.map((path) => [path, null]));
    await commitToBranch(root, name, gone, NEW_BRANCH.commit(from));
  }
  const landed = await isAncestor(root, sha, main);
  return [
    NEW_BRANCH.begun(name, from, sha),
    ...(landed ? [] : [NEW_BRANCH.order(name, from, localName(main))]),
  ];
}

/** `--whole`: compare `branch` with main again. */
export async function compareWhole(root: string, branch: string): Promise<string> {
  const main = localName(await mainRef(root));
  return forgetStart(root, branch)
    ? NEW_BRANCH.whole(branch, main)
    : NEW_BRANCH.notBegun(branch, main);
}
