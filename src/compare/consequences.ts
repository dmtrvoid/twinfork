// What was
// found after a step of a different outcome is its consequences, and they stay with the step until it is decided — the versions
// aligned or reloaded before that do not throw them away. The step's decision is its own item's verdict: accepted —
// «✓ Intended», its consequences become items of their own (`afterStep` it, the way to them through it); a remark that is no
// question — «✗ Wrong — comment», they leave the list and the count until the next round; neither — they wait, grey, under
// the step. Kept in the session's memory only: a keeper started anew forgets them, the person clicks again. Pure.
import type { Entry } from "./list.js";

/** How a step stands: undecided — its consequences wait under it; intended — they are items; wrong — sent back with it. */
export type StepStanding = "undecided" | "intended" | "wrong";

/** The person's word on a step's item, as the session holds it (`verdicts`). */
export interface StepMark {
  verdict?: string;
  question?: boolean;
}

/** The step's decision is its own item's verdict: accepted — intended; a remark that asks nothing — wrong; else undecided. */
export function stepStanding(mark: StepMark | undefined): StepStanding {
  if (mark?.verdict === "accepted") return "intended";
  if (mark?.verdict === "remark" && !mark.question) return "wrong";
  return "undecided";
}

/** What was found after a step, as it was seen — kept under the step's uid (`DivergedEntry.uid`) in the round it was found. */
export interface Kept {
  step: string;
  round: number;
  entries: Entry[];
}

/** An entry as it was seen, off screen. */
export const asItWas = (e: Entry): Entry => ("live" in e && e.live ? { ...e, live: false } : e);

/** A consequence as an item of its own: after its step, off screen — it was seen in a state the versions have left. */
export const asConsequence = (e: Entry, step: string): Entry => ({
  ...asItWas(e),
  afterStep: step,
});

/** What the screen says of the consequences a step holds back — undecided or sent back: the step card's tree. */
export interface ConsequencesView {
  /** The step's item. */
  step: string;
  standing: StepStanding;
  /** The consequences as they were seen: uid and words. */
  what: { uid: string; label: string; detail: string }[];
}

const viewOf = (k: Kept, standing: StepStanding): ConsequencesView => ({
  step: k.step,
  standing,
  what: k.entries.map((e) => ({ uid: e.uid, label: e.label, detail: e.detail })),
});

/**
 * Where each step's consequences go now. `kept` — what the session holds; `round` — the review's. An intended step's
 * consequences become items (`items`, for the list — it has them then, `afterStep` their step) and leave `kept`; a set of an
 * earlier round goes (the branch has a new commit: its states are gone, the step is seen anew); the rest stay — a set found
 * before the review came of the round the review brings.
 */
export function settle(
  kept: readonly Kept[],
  standingOf: (step: string) => StepStanding,
  round: number,
): { items: Entry[]; kept: Kept[] } {
  const items: Entry[] = [];
  const stay: Kept[] = [];
  for (const k of kept) {
    if (standingOf(k.step) === "intended")
      items.push(...k.entries.map((e) => asConsequence(e, k.step)));
    // Round 0: found before the review came — of the round it brings.
    else if (k.round === 0 || k.round >= round) stay.push({ ...k, round: k.round || round });
  }
  return { items, kept: stay };
}

/**
 * What the screen says of the consequences steps hold back: each set of `kept` (settled — none of them intended), then
 * `current`, what was found after the step the versions are diverged at so far, unless the step is intended (its finds
 * are items already) or nothing was found yet.
 */
export function consequencesViews(
  kept: readonly Kept[],
  current: Kept | null,
  standingOf: (step: string) => StepStanding,
): ConsequencesView[] {
  const sets = current?.entries.length ? [...kept, current] : kept;
  return sets.flatMap((k) => {
    const standing = standingOf(k.step);
    return standing === "intended" ? [] : [viewOf(k, standing)];
  });
}

/** Two sets of the same step (the person came past it twice): one, the later reading of an entry winning. */
export function keep(kept: readonly Kept[], add: Kept): Kept[] {
  const had = kept.find((k) => k.step === add.step);
  if (!had) return [...kept, add];
  const uids = new Set(add.entries.map((e) => e.uid));
  const merged = {
    ...add,
    entries: [...had.entries.filter((e) => !uids.has(e.uid)), ...add.entries],
  };
  return kept.map((k) => (k === had ? merged : k));
}
