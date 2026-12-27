// The words of the merge dialog that carry a number (Decisions.tsx `MergeBody`). The numbers are the decisions' — the unit of
// the panel's head (review/decisions.ts); the list under the title is every item that holds the merge.
import { acceptedWords } from "../../../../review/commit-words.js";
import { decidedAll } from "../../../../review/readiness.js";
import type { Readiness } from "../../../../review/types.js";
import { counted } from "../../../../text/labels.js";
import { MERGE, type NotDone } from "../../../../text/pile-words.js";
import { DECISION, RECHECK, TOLD_COUNT } from "../../../../text/review-words.js";

/**
 * The dialog's question: what the merge is held by, or that it is free to go. `onlyComments` — whatever is not accepted has a
 * comment of the person's the agent has not answered: there is nothing for the person to decide. `left` — of the branch's changes,
 * what is left by what the person does about it (merge-groups.ts): said before any other word.
 */
export function mergeTitle(
  r: Readiness,
  branch: string,
  round: number,
  onlyComments = false,
  left: NotDone = {},
): string {
  const d = r.decisions;
  if (left.notShown || left.notAccepted || left.notRead) return MERGE.title(left);
  if (decidedAll(r)) return `Merge ${branch} into main?`;
  if (r.told) return d.open ? TOLD_COUNT.mergeTitle(d.open) : TOLD_COUNT.mergeComments;
  // Nothing open and nothing to recheck: a comment on the whole branch holds it.
  if (!r.open.length) return d.recheck ? RECHECK.title(d.recheck, round) : TOLD_COUNT.mergeComments;
  if (d.accepted === d.total) return `Merge with open objections (${r.objections})?`;
  if (onlyComments && !d.recheck) return TOLD_COUNT.mergeComments;
  return `Merge with ${counted(d.open, "decision", "decisions")} not made?`;
}

/** The line of a branch ready to merge: `9 of 9 accepted · ready to merge`. */
export const readyLine = (r: Readiness): string =>
  `${acceptedWords(r.decisions)} · ${DECISION.readyToMerge}`;
