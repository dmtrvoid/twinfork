// What the review has not seen. Two sides can
// move: the branch — its tip is another change than the one on screen, whichever way it went (`branchMoved`: new commits, a
// reset back or aside, a rebase, an amend, main merged in); main — other work lands in it
// after the review started (`Pair.mainAt`), which the branch does not have. Only commits of code
// count (outside `.twinfork/`, as the merge guard counts): the agent's answers and our own «Send
// back to agent» commit move nothing. When main moved, whether a merge of the branch into it would
// conflict now — `git merge-tree --write-tree`, no folder touched; git older than 2.38 has none,
// and the line goes without it (said in the keeper's journal).
import { baseOf } from "../branch-start.js";
import {
  codeChanges,
  commitsBetween,
  gitAtLeast,
  isAncestor,
  localName,
  mergeBase,
} from "../git/index.js";
import { isSnapshot } from "../git/snapshot.js";
import { newCode } from "../review/commit-work.js";
import { wouldConflict } from "../review/merge.js";
import { OWN_FILES } from "../twinfork-files.js";
import { BEHIND_LIST, type Behind } from "../types.js";

/** What is on screen, and where the branch is now. */
export interface MovedInput {
  root: string;
  branch: string;
  /** The commit the pair's branch version is on. */
  at: string;
  /** The commit its base version is on: the merge-base `at` was compared with. */
  base: string;
  /** The branch tip now. */
  tip: string;
  /** `mainRef`'s answer (`main`, `origin/main`); undefined — read here. */
  main?: string;
}

export interface BehindInput extends MovedInput {
  main: string;
  /** Main's tip now. */
  mainTip: string;
  /** Main's tip when the review started; missing — main is not looked at. */
  mainAt?: string;
}

/** Said once per keeper: this git has no `merge-tree --write-tree`. */
let toldOldGit = false;

/**
 * Rule 4 against the tip: its merge-base with main is another one, and that is main taken into the branch (or such a merge
 * taken back) — not the branch taken into main. A merge into main makes the merge-base a commit of the branch's own line (its
 * tip, or the result committed just before), which shares more with `at` than the pair's base does; main merged in brings one
 * that shares with `at` exactly the old base, and a reset past that merge one that is before it.
 */
export async function baseMoved({ root, branch, at, base, tip, main }: MovedInput) {
  const now = await baseOf(root, branch, tip, main);
  return now !== base && isAncestor(root, await mergeBase(root, now, at), base);
}

/**
 * Is what the branch holds now another change than the one on screen? Asked of the two commits, never of how the branch got from
 * one to the other: other code, or the same code against another base. One rule with the round and the merge guard: an edit and
 * its revert are not a move, nor is the reviewed work itself, committed since.
 */
const branchMoved = async (i: MovedInput): Promise<boolean> =>
  i.tip !== i.at && ((await newCode(i.root, i.at, i.tip)) || (await baseMoved(i)));

/** The commits of the branch it no longer has: the snapshot on screen is none of them, only the commit under it. */
const takenOff = async ({ root, at, tip }: MovedInput) =>
  commitsBetween(root, (await isSnapshot(root, at)) ? `${at}^` : at, [tip], BEHIND_LIST);

/** What moved since the review's commits; undefined — nothing of code on either side. */
export async function behindOf(
  i: BehindInput,
  journal: (line: string) => void,
): Promise<Behind | undefined> {
  const behind: Behind = {};
  if (await branchMoved(i)) {
    // The count only says how far: the commits that touched code. None ahead — the branch went back, and what it left is said.
    const ahead = await commitsBetween(i.root, i.tip, [i.at], BEHIND_LIST);
    behind.branch = { tip: i.tip, ...ahead };
    const back = ahead.count ? undefined : await takenOff(i);
    if (back?.count) behind.branch.back = back;
  }
  if (i.mainAt && i.mainTip !== i.mainAt) {
    // What the branch tip has (it took main in) is not behind.
    const range = await commitsBetween(i.root, i.mainTip, [i.mainAt, i.tip], BEHIND_LIST);
    if (
      range.count &&
      (await codeChanges(i.root, i.mainAt, i.mainTip)).length &&
      (await lacks(i))
    ) {
      behind.main = { name: localName(i.main), tip: i.mainTip, ...range };
      const conflicts = await conflictsOf(i, journal);
      if (conflicts) behind.main.conflicts = conflicts;
    }
  }
  // Main may have moved before the review started (the reviews merged one after another) — a merge would
  // conflict all the same. Asked only when main has commits the tip does not.
  let files = behind.main?.conflicts;
  if (!behind.main && !(await isAncestor(i.root, i.mainTip, i.tip)))
    files = await conflictsOf(i, journal);
  if (files?.length) behind.conflict = { main: localName(i.main), files };
  return behind.branch || behind.main || behind.conflict ? behind : undefined;
}

/**
 * Main has code the tip does not: a merge of this very branch is a commit of main that brings the branch nothing — the agent
 * that goes on in it after the merge is not asked to update.
 */
const lacks = async ({ root, mainTip, tip }: BehindInput): Promise<boolean> =>
  (await codeChanges(root, await mergeBase(root, mainTip, tip), mainTip)).length > 0;

async function conflictsOf(
  i: BehindInput,
  journal: (line: string) => void,
): Promise<string[] | undefined> {
  if (!(await gitAtLeast(2, 38))) {
    if (!toldOldGit) journal("git older than 2.38: no merge-tree, main's conflict is not checked");
    toldOldGit = true;
    return undefined;
  }
  try {
    return await wouldConflict(i.root, i.mainTip, i.tip, OWN_FILES);
  } catch (e) {
    journal(`the conflict with ${localName(i.main)} is not checked: ${(e as Error).message}`);
    return undefined;
  }
}
