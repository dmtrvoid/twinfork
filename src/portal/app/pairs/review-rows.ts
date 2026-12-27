// The review sidebar's rows as data which reviews are «Reviews»
// and which are «Reviews without a branch», what stands at the right of a row, which branches are left for
// «Branches». One reading for every drawing of the list — the sidebar's sections, the narrow window's page and
// the rail's cells (use-review-rows.ts) — so they cannot disagree. Pure: no store, no browser.

import { saysReadyToMerge } from "../../../review/list-ready.js";
import type { Readiness } from "../../../review/types.js";
import { LEFT } from "../../../text/pile-words.js";
import { REVIEW_WORD } from "../../../text/shell-words.js";
import {
  type BranchInfo,
  type Liveness,
  type Pair,
  type PairStatus,
  reviewedCommit,
} from "../../../types.js";
import { currentStep, STEP_NAMES, short } from "./format";

/** How a row's right-hand word is inked: the default, quiet (stopped, gone) or danger (failed). */
export type WordTone = "normal" | "quiet" | "danger";

export interface ReviewRow {
  /** The pair itself: the row's card reads where it was started from and its commits. */
  pair: Pair;
  hash: string;
  branch: string;
  subject: string;
  state: PairStatus;
  liveness: Liveness;
  /** The ring's fill, 0..1: the share of the review accepted (up only). */
  accepted: number;
  /** The word at the right of the row: «0/5», «starting · postgres», «failed», «branch deleted». */
  word: string;
  tone: WordTone;
  /** A line under the branch's name: its folder is gone (the branch is not); null — none. */
  note: string | null;
  /** A line under the branch's name: its newest commit was not taken up; null — none. */
  follow: string | null;
}

/** What the branches store knows: before `loaded` or with an `error` the list says nothing about a review's branch. */
export interface BranchesRead {
  loaded: boolean;
  error: string | null;
  list: readonly BranchInfo[];
}

export interface ReviewRows {
  /** Reviews of branches that are on the list, newest first. */
  reviews: ReviewRow[];
  /** Reviews whose branch is not on the list (deleted, merged), newest first. */
  gone: ReviewRow[];
  /** The branches with no review, in the list's order. */
  branches: BranchInfo[];
  /** Of `branches`: open in a worktree, and the others. */
  worktree: BranchInfo[];
  other: BranchInfo[];
}

function wordOf(p: Pair, readiness: Readiness | undefined, gone: boolean) {
  const { total, accepted, toRead } = readiness?.decisions ?? { total: 0, accepted: 0, toRead: 0 };
  const share = total > 0 ? accepted / total : 0;
  const goneWord = gone
    ? (REVIEW_WORD.gone as Partial<Record<Liveness, string>>)[p.liveness]
    : undefined;
  if (goneWord) return { word: goneWord, tone: "quiet" as const, accepted: share };
  switch (p.status) {
    case "starting": {
      const s = currentStep(p);
      const word = s
        ? `${REVIEW_WORD.starting} · ${STEP_NAMES[s.id].toLowerCase()}`
        : REVIEW_WORD.starting;
      return { word, tone: "normal" as const, accepted: share };
    }
    case "failed":
      return { word: REVIEW_WORD.failed, tone: "danger" as const, accepted: share };
    case "stopped":
      return { word: REVIEW_WORD.stopped, tone: "quiet" as const, accepted: share };
    default:
      // Nothing is left to accept, and «4/4» would pass for all done.
      if (toRead > 0 && accepted === total)
        return { word: LEFT.toRead(toRead), tone: "normal" as const, accepted: share };
      if (!readiness || total === 0)
        return { word: REVIEW_WORD.ready, tone: "normal" as const, accepted: 0 };
      return {
        // «Ready to merge» only where the merge would go — not of a
        // snapshot, of new code the review has not taken up, of a branch in main or set back to it
        // (review/list-ready.ts); the count otherwise, as for a review not ready.
        word: saysReadyToMerge(p, readiness.ready)
          ? REVIEW_WORD.readyToMerge(total)
          : REVIEW_WORD.accepted(accepted, total),
        tone: "normal" as const,
        accepted: share,
      };
  }
}

/** The line under the branch's name about what became of the branch (its folder, its commit); null — none. */
function noteOf(p: Pair): string | null {
  if (p.liveness === "worktree-gone") return REVIEW_WORD.worktreeGone;
  if (p.liveness === "reset") return REVIEW_WORD.reset(reviewedCommit(p));
  return null;
}

function rowOf(p: Pair, readiness: Readiness | undefined, gone: boolean): ReviewRow {
  return {
    pair: p,
    hash: p.hash,
    branch: p.branch,
    subject: p.subject,
    state: p.status,
    liveness: p.liveness,
    ...wordOf(p, readiness, gone),
    note: noteOf(p),
    follow: p.follow ? REVIEW_WORD.followed(short(p.follow.tip)) : null,
  };
}

export function reviewRows(
  pairs: ReadonlyMap<string, Pair>,
  branches: BranchesRead,
  readiness: ReadonlyMap<string, Readiness>,
): ReviewRows {
  const sorted = [...pairs.values()].sort((a, b) => b.createdAt - a.createdAt);
  const names = new Set(branches.list.map((b) => b.name));
  // «Without a branch» is a claim about the list: made only once the list has been read.
  const known = branches.loaded && !branches.error;
  const isGone = (p: Pair) => known && !names.has(p.branch);
  const withReview = new Set(sorted.filter((p) => !isGone(p)).map((p) => p.branch));
  const free = branches.list.filter((b) => !withReview.has(b.name));
  return {
    reviews: sorted.filter((p) => !isGone(p)).map((p) => rowOf(p, readiness.get(p.hash), false)),
    gone: sorted.filter(isGone).map((p) => rowOf(p, readiness.get(p.hash), true)),
    branches: free,
    worktree: free.filter((b) => b.checkout?.kind === "worktree"),
    other: free.filter((b) => b.checkout?.kind !== "worktree"),
  };
}
