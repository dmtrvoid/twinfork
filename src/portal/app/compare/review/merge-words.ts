// The words of the merge dialog that carry a number (Decisions.tsx `MergeBody`). The numbers are the decisions' — the unit of
// the panel's head (review/decisions.ts); the list under the title is every item that holds the merge.
import { acceptedWords } from "../../../../review/commit-words.js";
import { decidedAll } from "../../../../review/readiness.js";
import type { Readiness } from "../../../../review/types.js";
import { counted } from "../../../../text/labels.js";
import { DECISION, RECHECK } from "../../../../text/review-words.js";

/** The dialog's question: what the merge is held by, or that it is free to go. */
export function mergeTitle(r: Readiness, branch: string, round: number): string {
  const d = r.decisions;
  if (decidedAll(r)) return `Merge ${branch} into main?`;
  if (!r.open.length) return RECHECK.title(d.recheck, round);
  if (d.accepted === d.total) return `Merge with open objections (${r.objections})?`;
  return `Merge with ${counted(d.open, "decision", "decisions")} not made?`;
}

/** The line of a branch ready to merge: `9 of 9 accepted · ready to merge`. */
export const readyLine = (r: Readiness): string =>
  `${acceptedWords(r.decisions)} · ${DECISION.readyToMerge}`;
