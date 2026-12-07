// The last decision ends the selection (seen on a real review: «Review complete» in the panel, and over the site
// the spotlight and the callout of the item just accepted — «a highlight nobody knows how to turn off, it looks unfinished»).
// The moment nothing on the list is left to decide — whichever way the last word came: the item's button, A, a group's
// accept, another tab — the selection goes. Only that moment: an item picked after it, or a review that opens already
// decided, keeps its selection.
// A lens open at that moment stays (the person is looking into it, and may take a change's accept back there — chapter 05):
// the selection goes when the lens is closed, unless something was opened to decide again meanwhile.
import { useEffect, useRef } from "react";
import { useCompare } from "../model";
import { useCount, useReviewView } from "./state";

/** The open items went from some to none: the selection is to go. `was` undefined — no count known before. */
export const decidedJustNow = (was: number | undefined, now: number): boolean =>
  was !== undefined && was > 0 && now === 0;

export function useSelectionEndsWithReview(): void {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { unseen } = useCount();
  const lensOpen = state.lens !== null || state.lensGroup !== null;
  // Before the review and the list are both in, the count says nothing about decisions: it is not remembered.
  const known = view !== null && state.entries.length > 0;
  const was = useRef<number | undefined>(undefined);
  /** The review ended with a lens open: the selection goes when it closes. */
  const pending = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the count's change and the lens closing end the selection
  useEffect(() => {
    if (!known) return;
    const before = was.current;
    was.current = unseen;
    if (unseen > 0) pending.current = false;
    if (decidedJustNow(before, unseen) && state.selection) pending.current = true;
    if (pending.current && !lensOpen) {
      pending.current = false;
      if (state.selection) actions.select(null);
    }
  }, [known, unseen, lensOpen]);
}
