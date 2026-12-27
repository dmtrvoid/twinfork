// Only what was on screen is accepted by itself. What of the branch's edits that is not — to be shown yet, or in a block under the
// cards — is one answer for every input that accepts: the buttons, A, the mark in a row, a group, the controller's own write.
// Where an edit stands is the keeper's rule (review/pile-rule.ts); what the person does with it instead — main-act.ts.
import { isBeingTold } from "../../../../compare/edit-rows.js";
import { wordsGoTo } from "../../../../compare/rows.js";
import { pileOf } from "../../../../review/pile-rule.js";
import { type CompareState, useCompare } from "../model";
import { comparingNow } from "../screenSays";
import { editsOf } from "./state";

/** `on-the-way` — not shown yet, and its page is being opened or compared: wait. */
export type Unseen = "unseen" | "on-the-way";

type Screen = Pick<
  CompareState,
  "review" | "selection" | "status" | "diff" | "held" | "requests" | "entries" | "run"
>;

/** `about` — an edit, or a difference: the word on it goes to its edit (`wordsGoTo`). null — an accept may be given. */
export function unseenOf(s: Screen, about: string): Unseen | null {
  const review = s.review?.review;
  const uid = wordsGoTo(review, s.selection, about);
  const item = review?.items.find((i) => i.id === uid);
  const pile = item && pileOf(item);
  if (!pile || pile.pile === "shown") return null;
  return pile.pile === "to-show" && isGoing(s) ? "on-the-way" : "unseen";
}

/** What is on its way may show it in a moment. */
export function isGoing(s: Screen): boolean {
  const index = editsOf(s.review);
  return (
    comparingNow(s) ||
    // A run the person plays step by step stands still between the steps: nothing is on the way.
    (s.run?.status.state === "running" && !s.run.status.paused) ||
    (!!index && s.entries.some((e) => isBeingTold(e, index)))
  );
}

export const useUnseen = (about: string): Unseen | null => unseenOf(useCompare().state, about);
