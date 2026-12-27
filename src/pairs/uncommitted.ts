// What a look at the branch's folder means for the review: is there work the review does not show, and since when. A pure
// decision: the keeper reads the folder (`workOf`) and carries out what this says. Nothing is taken up by itself: the line
// over the versions offers it, the person moves to it.
import type { FolderWork } from "../git/snapshot.js";
import type { Pair, Uncommitted } from "../types.js";

/** How often the keeper looks at the folders of running reviews: one `git status` per review. */
export const FOLDER_LOOK_MS = 5_000;
/** How many paths the line names; the rest is a count. */
export const FILES_LISTED = 5;

/** What the keeper remembers of a folder between looks. */
export interface FolderMemo {
  sig: string;
  /** When the work last changed, as far as the looks can tell. */
  at: number;
  newest?: number;
}

export interface FolderLook {
  memo?: FolderMemo;
  uncommitted?: Uncommitted;
}

/**
 * When the work last changed: a file written later than before — its own time (a look comes up to `FOLDER_LOOK_MS`
 * late); another change (a file deleted, renamed back) — the look that saw it.
 */
function changedAt(work: FolderWork, memo: FolderMemo | undefined, now: number): number {
  if (memo?.sig === work.sig) return memo.at;
  const newer =
    work.newest !== undefined && (memo?.newest === undefined || work.newest > memo.newest);
  return newer ? Math.min(work.newest as number, now) : now;
}

export function lookAtFolder(
  work: FolderWork | undefined,
  memo: FolderMemo | undefined,
  pair: Pick<Pair, "snapshot">,
  now: number,
): FolderLook {
  if (!work) return {};
  const at = changedAt(work, memo, now);
  const next: FolderMemo = {
    sig: work.sig,
    at,
    ...(work.newest === undefined ? {} : { newest: work.newest }),
  };
  // The review is that very snapshot: nothing newer. A commit of only `.twinfork/` under it changes no work.
  if (pair.snapshot?.sig === work.sig) return { memo: next };
  return {
    memo: next,
    uncommitted: { files: work.files.slice(0, FILES_LISTED), count: work.files.length, at },
  };
}
