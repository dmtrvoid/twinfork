// Which code a merge may take: the code of the last round the pair came up on, on the same merge-base with main. Not «the round is checked» (compared and
// opened): that is `roundChecked`, review/checked.ts — this one is about which code, that one about whether anybody
// looked. One answer for the merge (`Reviews.merge`) and for the readers that must not promise what it would refuse
// (`twinfork status`, the agents' status line).
//
// Each refusal says its own reason and the way on — the branch is in main already; the review
// looked at uncommitted work (commit it); the review is stopped and the new code waits for it; new
// code the review takes up by itself.

import {
  baseOf,
  codeChanges,
  isAncestor,
  mainRef,
  newestCodeCommit,
  resolveSha,
} from "../git/index.js";
import { isSnapshot } from "../git/snapshot.js";
import { shellQuote } from "../shell.js";
import { BASE_MOVED, MERGE_REFUSAL } from "../text/review-words.js";
import type { Pair } from "../types.js";
import { type MergeRefused, refuse } from "./merge.js";
import type { Round } from "./types.js";

/** As much of the pair as the answer reads: is the review stopped, does it follow the branch anyway. */
export type PairLife = Pick<Pair, "status" | "autoFollow">;

/**
 * Why a merge of `rev` (the branch's tip, or the final review on it) is refused by what was reviewed; null — it is the
 * reviewed code. `rounds` — the review's; `pair` — its pair, if the caller knows it (a stopped one takes no new commit
 * up by itself).
 */
export async function reviewedCodeRefusal(
  root: string,
  branch: string,
  rounds: readonly Round[],
  rev: string,
  pair?: PairLife,
  seen?: string,
): Promise<MergeRefused | null> {
  const checked = [...rounds].reverse().find((r) => r.readyAt);
  // The branch commit the review stood on: a snapshot's is the commit it was taken on (`reviewedCommit`, src/types.ts).
  const snapshot = checked !== undefined && (await isSnapshot(root, checked.branch));
  const reviewed = checked && (snapshot ? `${checked.branch}^` : checked.branch);
  // The review looked at a snapshot and the branch still has the code the snapshot was taken on: the work is not
  // committed (a new branch's may even be all there is — before «in main already»). Twinfork does not merge a snapshot.
  if (snapshot && reviewed && !(await codeChanges(root, reviewed, rev)).length) {
    return refuse("uncommitted", MERGE_REFUSAL.uncommitted);
  }
  // No main: the merge itself says so.
  const main = await mainRef(root).catch(() => undefined);
  // In main already: before the base, which a merged branch has moved to its own tip. Unless the commit the review looked
  // at is not in main — the branch was set back to a main that moved on: no round comes,
  // the way on is to bring the branch back.
  if (main && (await isAncestor(root, rev, main))) {
    if (reviewed && !(await isAncestor(root, reviewed, main))) {
      const sha = await resolveSha(root, reviewed);
      return refuse("reset", MERGE_REFUSAL.reset(branch, shellQuote(branch), sha));
    }
    return refuse("merged", MERGE_REFUSAL.merged(branch, main));
  }
  if (!checked) return refuse("not-reviewed", MERGE_REFUSAL.notReviewed);
  // The same code on another merge-base is another change against main.
  if (main && (await baseOf(root, rev, main)) !== checked.base) {
    return refuse("base-moved", BASE_MOVED);
  }
  // The commit the person saw when the dialog opened (`seen`) is what goes — the pair coming up on a new
  // commit by itself makes it the «reviewed code» of a later round, but not the one that was on the screen.
  const from = (await codeChanges(root, checked.branch, rev)).length
    ? checked.branch
    : seen && (await unseenCode(root, seen, rev))
      ? seen
      : null;
  if (!from) return null;
  const commit = await newestCodeCommit(root, from, rev);
  return pair?.status === "stopped" && !pair.autoFollow
    ? refuse("stopped", MERGE_REFUSAL.stopped(commit))
    : refuse("new-commit", MERGE_REFUSAL.newCommit(commit));
}

/** Is there code in `rev` the screen of `seen` did not have? A commit the keeper cannot read is not the one that was seen. */
const unseenCode = async (root: string, seen: string, rev: string): Promise<boolean> =>
  (await codeChanges(root, seen, rev).catch(() => ["?"])).length > 0;
