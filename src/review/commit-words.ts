// The subjects of the commits Twinfork makes in a branch: the feedback it sends back, the final review it commits before a merge,
// and the merge itself. Each says how much of the review is accepted — in decisions, the unit of the head of the panel
// (review/decisions.ts).
import { withoutSeeing } from "../text/hold-words.js";
import type { DecisionCount } from "./types.js";

/**
 * `3 of 9 accepted`, `3 of 9 accepted, 1 without seeing it`: also the panel's merge dialog (merge-words.ts), `feedback.md` and
 * `twinfork status` (adapters/status-text.ts).
 */
export const acceptedWords = (d: Pick<DecisionCount, "accepted" | "total" | "unseen">): string =>
  `${d.accepted} of ${d.total} accepted${d.unseen ? `, ${withoutSeeing(d.unseen)}` : ""}`;

export const feedbackSubject = (round: number, d: DecisionCount): string =>
  `twinfork: feedback, round ${round} (${acceptedWords(d)})`;

export const resultSubject = (d: DecisionCount): string =>
  `twinfork: review result (${acceptedWords(d)})`;

export const mergeSubject = (branch: string, d: DecisionCount): string =>
  `Merge branch '${branch}' (Twinfork: ${acceptedWords(d)})`;
