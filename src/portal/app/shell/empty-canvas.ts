// What the canvas with no review open says, as a decision on data (EmptyCanvas.tsx draws it). Pure, so every state is tested without a browser (empty-canvas.test.ts).
import type { PairStatus } from "../../../types.js";

export type EmptyCanvasSays =
  /** Nothing: the lists have not come yet, or a review that is up is about to open in the canvas. */
  | "nothing"
  /** No branch to review at all — how to begin. */
  | "no-branches"
  /** A review is starting: the canvas opens it once it is up. */
  | "starting"
  /** Reviews there were, and no branch is left: everything is merged or gone. */
  | "all-merged"
  /** Branches, no review: «Start review» on any of them. */
  | "no-reviews";

export interface EmptyCanvasInput {
  /** The reviews' and the branches' lists have both answered: before it an empty list says nothing. */
  loaded: boolean;
  /** The branches could not be read: that is not «no branches». */
  branchesError: boolean;
  branches: number;
  /** The states of the reviews. */
  reviews: readonly PairStatus[];
  /** A review that is up exists: the portal opens it in a moment (App.tsx), nothing to say meanwhile. */
  opening: boolean;
}

export function emptyCanvasSays(i: EmptyCanvasInput): EmptyCanvasSays {
  if (i.opening || !i.loaded) return "nothing";
  if (!i.branchesError && i.branches === 0 && i.reviews.length === 0) return "no-branches";
  if (i.reviews.includes("starting")) return "starting";
  return !i.branchesError && i.branches === 0 ? "all-merged" : "no-reviews";
}
