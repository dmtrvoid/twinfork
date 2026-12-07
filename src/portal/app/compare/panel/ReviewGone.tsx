// The decisions of this review were on disk and are not (`.twinfork/state` was removed while no keeper held the
// review — `git clean -fdx`). Over the items, until the person's first word: «Decide again». No item: nothing to accept,
// no number, J / K walk past it.
import { REVIEW_GONE } from "../../../../text/gone-words.js";
import { useCompare } from "../model";

export function ReviewGone() {
  const { state } = useCompare();
  // A review that ended (its pair removed: Discard, clean) has no decisions left to decide again.
  if (!state.review?.lost || state.removed) return null;
  return (
    <section
      data-review-gone
      role="status"
      className="mx-0.5 my-1.5 rounded-lg bg-kind-changed-soft px-2.5 py-2 text-meta text-kind-changed-ink"
    >
      <b className="font-semibold">{REVIEW_GONE.lead}</b> {REVIEW_GONE.rest}
    </section>
  );
}
