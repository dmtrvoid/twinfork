// What a look at the branch's folder means for the review: is there work the review does
// not show, since when, and — with «Always show latest» — is it time to take the snapshot. A pure decision: the keeper
// reads the folder (`workOf`) and carries out what this says.
import type { FolderWork } from "../git/snapshot.js";
import { QUIET_S } from "../text/shell-words.js";
import type { Pair, Uncommitted } from "../types.js";

/** How often the keeper looks at the folders of running reviews: one `git status` per review. */
export const FOLDER_LOOK_MS = 5_000;
/** «Always show latest» takes the snapshot once the folder has not changed for this long. */
export const QUIET_MS = QUIET_S * 1000;
/** How many paths the line names; the rest is a count. */
export const FILES_LISTED = 5;

/** What the keeper remembers of a folder between looks. */
export interface FolderMemo {
  sig: string;
  /** When the work last changed, as far as the looks can tell. */
  at: number;
  newest?: number;
  /** The work whose «Always show latest» snapshot failed: tried again once the work changes. */
  failed?: string;
}

export interface FolderLook {
  memo?: FolderMemo;
  uncommitted?: Uncommitted;
  /** «Always show latest» and the edits are quiet: take the snapshot now. */
  take: boolean;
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
  pair: Pick<Pair, "snapshot" | "followEdits">,
  now: number,
): FolderLook {
  if (!work) return { take: false };
  const at = changedAt(work, memo, now);
  const next: FolderMemo = {
    sig: work.sig,
    at,
    ...(work.newest === undefined ? {} : { newest: work.newest }),
    ...(memo?.failed === work.sig ? { failed: work.sig } : {}),
  };
  // The review is that very snapshot: nothing newer.
  const shown = pair.snapshot?.tip === work.tip && pair.snapshot.sig === work.sig;
  if (shown) return { memo: next, take: false };
  return {
    memo: next,
    uncommitted: { files: work.files.slice(0, FILES_LISTED), count: work.files.length, at },
    take: pair.followEdits === true && now - at >= QUIET_MS && next.failed !== work.sig,
  };
}
