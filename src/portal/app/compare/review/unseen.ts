// «Accept» of an edit nothing of which was ever on screen is another act than accepting what was looked at: it says so on its
// button, counts apart and holds the merge. One answer for every input that accepts — the buttons, A, the mark in a row, the
// controller's own write. What was on screen is the keeper's to know (review/by-eye.ts `lookedAt`).
import { isBeingTold } from "../../../../compare/edit-rows.js";
import { isBlind, lookedAt } from "../../../../review/by-eye.js";
import { verdictOf } from "../../../../review/thread.js";
import { type CompareState, useCompare } from "../model";
import { comparingNow } from "../screenSays";
import { editsOf } from "./state";

/**
 * `unseen` — an accept now is one without seeing it; `on-the-way` — so it would be, but its page is being opened or compared:
 * wait; `accepted` — accepted so; `seen-since` — accepted so, and on screen since: there to accept again. Null — neither.
 */
export type Unseen = "unseen" | "on-the-way" | "accepted" | "seen-since";

type Screen = Pick<
  CompareState,
  "review" | "status" | "diff" | "held" | "requests" | "entries" | "run"
>;

export function unseenOf(s: Screen, id: string): Unseen | null {
  const review = s.review?.review;
  const item = review?.items.find((i) => i.id === id);
  if (!review || item?.subject.kind !== "edit") return null;
  const looked = lookedAt(item.subject);
  if (verdictOf(item) === "accepted") {
    if (!isBlind(item)) return null;
    return looked ? "seen-since" : "accepted";
  }
  if (looked) return null;
  const index = editsOf(s.review);
  const going =
    comparingNow(s) ||
    // A run the person plays step by step stands still between the steps: nothing is on the way.
    (s.run?.status.state === "running" && !s.run.status.paused) ||
    (!!index && s.entries.some((e) => isBeingTold(e, index)));
  return going ? "on-the-way" : "unseen";
}

export const useUnseen = (id: string): Unseen | null => unseenOf(useCompare().state, id);
