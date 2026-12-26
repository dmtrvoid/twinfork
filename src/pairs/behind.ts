// What the review has not seen. Two sides can
// move: the branch — the agent commits past the commit the pair is on; main — other work lands in it
// after the review started (`Pair.mainAt`), which the branch does not have. Only commits of code
// count (outside `.twinfork/`, as the merge guard counts): the agent's answers and our own «Send
// back to agent» commit move nothing. When main moved, whether a merge of the branch into it would
// conflict now — `git merge-tree --write-tree`, no folder touched; git older than 2.38 has none,
// and the line goes without it (said in the keeper's journal).
import {
  codeChanges,
  commitsBetween,
  gitAtLeast,
  isAncestor,
  localName,
  mergeBase,
} from "../git/index.js";
import { newCode } from "../review/commit-work.js";
import { wouldConflict } from "../review/merge.js";
import { OWN_FILES } from "../twinfork-files.js";
import { BEHIND_LIST, type Behind } from "../types.js";

export interface BehindInput {
  root: string;
  /** The commit the pair's branch version is on. */
  at: string;
  /** The branch tip now. */
  tip: string;
  /** `mainRef`'s answer (`main`, `origin/main`) and its tip now. */
  main: string;
  mainTip: string;
  /** Main's tip when the review started; missing — main is not looked at. */
  mainAt?: string;
}

/** Said once per keeper: this git has no `merge-tree --write-tree`. */
let toldOldGit = false;

/** What moved since the review's commits; undefined — nothing of code on either side. */
export async function behindOf(
  i: BehindInput,
  journal: (line: string) => void,
): Promise<Behind | undefined> {
  const behind: Behind = {};
  if (i.tip !== i.at) {
    const { count, commits } = await commitsBetween(i.root, i.tip, [i.at], BEHIND_LIST);
    // One rule with the round and the merge guard: new code is a non-empty diff of the two commits,
    // so an edit and its revert are not «behind», nor is the reviewed work itself, committed since. The count stays the commits that touched code.
    if (count && (await newCode(i.root, i.at, i.tip))) {
      behind.branch = { tip: i.tip, count, commits };
    }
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
