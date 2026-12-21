// The review on an older commit of the branch (older.tsx): its changes are the latest commit's, and the pages on screen are not —
// there the list is what the pages show, with no change named for it. Pure.
import { readiness } from "../../../review/readiness.js";
import type { ReviewState } from "../../keeper";

export function withoutEdits(state: ReviewState): ReviewState {
  const items = state.review.items.flatMap(({ edits: _e, ...i }) =>
    i.subject.kind === "edit" ? [] : [i],
  );
  const review = { ...state.review, items };
  return { ...state, review, readiness: readiness(review) };
}
