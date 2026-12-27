// The branches of the repository a review can start from: local, not merged into main, by
// their commits. Where a branch is checked out (the main folder or any linked worktree, an
// agent's or the person's) comes from `git worktree list` — no folder is configured — with what
// is uncommitted there: the review takes it as a snapshot. A new branch of a
// worktree has no commit of its own and git counts it merged: it is listed while its worktree has
// work in it or an agent works on it — the first thing a new user does.
import { existsSync, realpathSync } from "node:fs";
import type { BranchCheckout, BranchInfo, CodeSize } from "../types.js";
import {
  type CommitHead,
  codeHead,
  codeSize,
  commitsAhead,
  dirtyCount,
  firstSubject,
  fullMainRef,
  git,
  headOf,
  isOwnWorktree,
  localName,
  mainRef,
  mergeBase,
  worktrees,
} from "./index.js";

const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

/** The folder a branch is open in; `head` — the branch's tip, as git lists it with the folder. */
type OpenFolder = Omit<BranchCheckout, "dirty"> & { head?: string };

/** Where each branch is open: the main folder or a linked worktree — not Twinfork's own, not gone. */
export async function openIn(root: string): Promise<Map<string, OpenFolder>> {
  const mainFolder = real(root);
  const open = new Map<string, OpenFolder>();
  for (const w of await worktrees(root)) {
    if (!w.branch || isOwnWorktree(w) || !existsSync(w.path)) continue;
    const kind = real(w.path) === mainFolder ? "main" : "worktree";
    open.set(w.branch, { kind, path: w.path, head: w.head });
  }
  return open;
}

/**
 * What a branch is called by: the subject of its FIRST commit (`main..rev`, merges skipped, Twinfork's own review commits
 * in `.twinfork/` not counted) — the task is stated there, the tip is often «Fix formatting»; the author is the tip's.
 * A branch with no commit of its own is called by its last commit, as before.
 */
async function workHead(root: string, main: string, rev: string): Promise<CommitHead> {
  const tip = await codeHead(root, rev);
  const head = tip.subject ? tip : await headOf(root, rev);
  const first = await firstSubject(root, main, rev).catch(() => "");
  return first ? { ...head, subject: first } : head;
}

export const workSubject = async (root: string, main: string, rev: string): Promise<string> =>
  (await workHead(root, main, rev)).subject;

/**
 * What git said of the commits last listed, per repository: a commit never changes, nor what two of them differ in. The list is
 * asked for every 30 s by each screen that shows it, so only a branch that moved — or a main that moved its merge-base — is asked
 * about anew; a question on its way is shared.
 */
const answers = new Map<string, Map<string, Promise<unknown>>>();

/** The answers kept for `root` as one listing asks them; `forget` drops those it did not. */
function keptAnswers(root: string) {
  const kept = answers.get(root) ?? new Map<string, Promise<unknown>>();
  answers.set(root, kept);
  const used = new Set<string>();
  return {
    of<T>(key: string, ask: () => Promise<T>): Promise<T> {
      used.add(key);
      let answer = kept.get(key) as Promise<T> | undefined;
      if (!answer) {
        answer = ask();
        kept.set(key, answer);
        answer.catch(() => kept.delete(key));
      }
      return answer;
    },
    forget() {
      for (const key of kept.keys()) if (!used.has(key)) kept.delete(key);
    },
  };
}

const withDirty = async ({
  kind,
  path,
}: Omit<BranchCheckout, "dirty">): Promise<BranchCheckout> => ({
  kind,
  path,
  dirty: await dirtyCount(path).catch(() => 0),
});

/**
 * The folder `branch` is open in; null — it is open nowhere. The one answer to «where is this
 * branch» for the list, the start of a review (the agent's worktree), discard and merge (git
 * will not delete or merge into a branch that is open elsewhere).
 */
export async function whereOpen(
  root: string,
  branch: string,
): Promise<Omit<BranchCheckout, "dirty"> | null> {
  const open = (await openIn(root)).get(branch);
  return open ? { kind: open.kind, path: open.path } : null;
}

/** As `whereOpen`, with what is not committed there (the CLI's warning). */
export async function checkoutOf(root: string, branch: string): Promise<BranchCheckout | null> {
  const open = await whereOpen(root, branch);
  return open ? withDirty(open) : null;
}

/** The commit a branch began on, when that is work main does not have (`startOf`, src/branch-start.ts); undefined — its own is over main. */
type StartOf = (
  root: string,
  branch: string,
  tip: string,
  main: string,
) => Promise<{ sha: string } | undefined>;

/**
 * Local branches not merged into main, newest commit first, with where each one is open; then the
 * branches of worktrees with no commit of their own that have work in them, or are in `withAgents`.
 */
export async function listBranches(
  root: string,
  withAgents: ReadonlySet<string> = new Set(),
  startOf: StartOf = async () => undefined,
): Promise<BranchInfo[]> {
  const main = await mainRef(root);
  const fullMain = await fullMainRef(root);
  // `%(refname)` and the prefix cut by hand: `%(refname:short)` calls a branch that a tag shares its name with
  // `heads/<name>`, and every question about it after that is about a branch that is not there.
  const refs = await git(root, [
    "for-each-ref",
    `--no-merged=${fullMain}`,
    "--sort=-committerdate",
    "--format=%(refname)%00%(committerdate:unix)%00%(objectname)",
    "refs/heads",
  ]);
  const open = await openIn(root);
  const mainTip = await git(root, ["rev-parse", fullMain]);
  const kept = keptAnswers(root);
  /** Two histories with no commit in common have no branch point: no size, the branch is listed all the same. */
  const sizeOf = async (tip: string, start?: string): Promise<CodeSize | null> => {
    try {
      const base =
        start ?? (await kept.of(`base ${mainTip} ${tip}`, () => mergeBase(root, mainTip, tip)));
      return await kept.of(`size ${base} ${tip}`, () => codeSize(root, base, tip));
    } catch {
      return null;
    }
  };
  const listed = Promise.all(
    refs
      .split("\n")
      .filter(Boolean)
      .map(async (line): Promise<BranchInfo> => {
        const [ref = "", unix = "0", tip = ""] = line.split("\0");
        const name = ref.replace(/^refs\/heads\//, "");
        const where = open.get(name);
        // Its own work: a branch begun on another's is counted from there, as its review is compared.
        const start = (await startOf(root, name, tip, fullMain))?.sha;
        const since = start ?? fullMain;
        const [head, ahead, size, checkout] = await Promise.all([
          kept.of(`head ${start ?? ""} ${tip}`, () => workHead(root, since, tip)),
          kept.of(`ahead ${start ?? mainTip} ${tip}`, () => commitsAhead(root, since, name)),
          sizeOf(tip, start),
          where ? withDirty(where) : null,
        ]);
        return { name, ...head, committedAt: Number(unix) * 1000, ahead, size, checkout };
      }),
  );
  const named = new Set(
    refs.split("\n").map((line) => line.split("\0")[0]?.replace(/^refs\/heads\//, "")),
  );
  const fresh: BranchInfo[] = [];
  for (const [name, where] of open) {
    if (where.kind !== "worktree" || named.has(name) || name === localName(main)) continue;
    const checkout = await withDirty(where);
    if (!checkout.dirty && !withAgents.has(name)) continue;
    const unix = await git(root, ["log", "-1", "--format=%ct", `refs/heads/${name}`]);
    const subject = await workSubject(root, fullMain, `refs/heads/${name}`);
    // No commit of its own: the subject is main's, and so would the author be.
    fresh.push({
      name,
      subject,
      author: "",
      committedAt: Number(unix) * 1000,
      ahead: 0,
      size: null,
      checkout,
    });
  }
  const all = [...fresh, ...(await listed)];
  kept.forget();
  return all;
}
