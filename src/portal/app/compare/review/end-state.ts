// What the review came to, as the end card draws it (EndCard.tsx): a pure function of the review's
// count and the pair, so its table runs in node (end-state.test.ts).
import type { Liveness } from "../../../../types.js";

/** `reset` — the branch was set back to main and the reviewed commit is not there. */
export type EndState = "complete" | "comments" | "sent" | "merged" | "reset";

/** The branch is in main, or was set back to it: the review is over, nothing goes to the agent any more. */
export const isOver = (l: Liveness | undefined): l is "merged" | "reset" =>
  l === "merged" || l === "reset";

/** What the review came to; null — something is still left to decide (or nothing to say yet). */
export function endStateOf(o: {
  liveness: Liveness | undefined;
  /** The latest commit's review (not an older commit): only then a decision is taken. */
  canDecide: boolean;
  ready: boolean;
  conflict: number;
  total: number;
  unseen: number;
  recheck: number;
  /** Comments to send (redo, questions, objections). */
  comments: number;
  /** Everything said went back to the agent and waits for it (`allOut`). */
  returned: boolean;
  /** Told as changes: the two ways on stand in the head (ToldDecision.tsx), no card says them once more. */
  told?: boolean;
}): EndState | null {
  if (isOver(o.liveness)) return o.liveness;
  if (!o.canDecide || o.total === 0) return null;
  if (o.ready && !o.conflict) return o.told ? null : "complete";
  if (o.unseen > 0 || o.recheck > 0 || o.comments === 0) return null;
  if (o.returned) return "sent";
  return o.told ? null : "comments";
}
