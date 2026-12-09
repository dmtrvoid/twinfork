// Whether the versions have caught up with each other's steps: list
// items are born only from comparing versions that did the same steps. A version is behind while
// a mirrored step sent to it is not answered — its agent sends a snapshot right before the answer,
// even of an unchanged page —, while its newest snapshot is ahead of the steps it reported (the
// person's typing, an action whose window is still open: `Snapshot.ahead`; a step it told before its
// window closed, until its snapshot after the window), and while
// its document has not yet been quiet, DOM and network both: it may still be drawing the page
// (`Snapshot.loading`), and while its newest snapshot was taken with a
// data request of its document unanswered: the page may be drawn without its data, and an equal page
// in both versions would fix every item of it (`Snapshot.unanswered`). Meanwhile the list takes no new
// items, buries none, and nothing is marked (EntryList.hold).
//
// Without this the leader's snapshot of typed values met the other version's snapshot from
// before it repeated the typing: «Field … changed» items of a state the person had already left
// (the «6 left» of chapter 19 instead of 4).

import { PAGE_LOAD_MAX_MS, STEP_TIMEOUT_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";

/**
 * A step never answered (the frame went without a new document), a leader ahead without a
 * snapshot after, or a document that never says it is drawn (a page that polls without pause)
 * holds the list no longer than this: twice the time the agent tries a step.
 */
export const CATCHUP_MAX_MS = 2 * STEP_TIMEOUT_MS;

/**
 * A data request that never answers (a long poll, a request the server forgot) holds the
 * list no longer than this — far longer than a page still drawing: an API silent for 20 s and more is
 * what made equal unfinished pages fix their items.
 */
export const UNANSWERED_MAX_MS = 60_000;

/**
 * What the list waits for: one reason (a version and why) is named; several at once name no
 * version. `step` — a mirrored step the version has not answered; `ahead` — its snapshot is ahead of
 * the steps it reported; `loading` — its document is still drawing.
 */
export type Waiting =
  | { side: Side; why: "step" | "ahead" | "loading" }
  | { side: null; why: "several" };

export class Catchup {
  /** Mirrored steps sent and not answered yet: act → the version that repeats it, when. */
  private steps = new Map<number, { side: Side; at: number }>();
  /**
   * Steps sent on the leader's early word, before its window closed — act → the
   * leader, when. Its newest snapshot is from before the step until the one it sends right after the window (the
   * first not `ahead`): the other version's answer may come first, and the list would meet it with the page the
   * person had left. While the other version has not answered, that is the reason named.
   */
  private told = new Map<number, { side: Side; at: number }>();
  /** When each version's newest snapshot came, if it was ahead of its reported steps. */
  private ahead: Record<Side, number | null> = { base: null, branch: null };
  /** When each version's document first sent a snapshot while still drawing (null — drawn). */
  private loading: Record<Side, number | null> = { base: null, branch: null };
  /**
   * When each version's run of snapshots taken with a data request unanswered began (null —
   * its newest snapshot had every request answered).
   */
  private unanswered: Record<Side, number | null> = { base: null, branch: null };

  /** Mirrored step `act` went to `side`; `leader` — on its early word, its window still open (see `told`). */
  sent(act: number, side: Side, now: number, leader?: Side) {
    this.steps.set(act, { side, at: now });
    if (leader) this.told.set(act, { side: leader, at: now });
  }

  /** The answer to step `act` (its snapshot came right before). */
  answered(act: number) {
    this.steps.delete(act);
  }

  snapshot(side: Side, s: { ahead?: true; loading?: true; unanswered?: true }, now: number) {
    this.ahead[side] = s.ahead ? now : null;
    // A leader's snapshot not ahead comes after its window closed: its page after the steps it told.
    if (!s.ahead) this.forget(this.told, side);
    // Counted from the document's first snapshot still drawing, not from its latest.
    this.loading[side] = s.loading ? (this.loading[side] ?? now) : null;
    // Counted from the first snapshot still waiting for its data, until one that is not.
    this.unanswered[side] = s.unanswered ? (this.unanswered[side] ?? now) : null;
  }

  /** A new document in `side`: answers its predecessor owed never come (the step loaded a page). */
  hello(side: Side) {
    this.forget(this.steps, side);
    this.forget(this.told, side);
    this.ahead[side] = null;
    this.loading[side] = null;
    this.unanswered[side] = null;
  }

  private forget(of: Map<number, { side: Side }>, side: Side) {
    for (const [act, s] of of) if (s.side === side) of.delete(act);
  }

  clear() {
    this.steps.clear();
    this.told.clear();
    this.ahead = { base: null, branch: null };
    this.loading = { base: null, branch: null };
    this.unanswered = { base: null, branch: null };
  }

  /**
   * What the list waits for (a version has not caught up and has not been waited for longer than
   * CATCHUP_MAX_MS, UNANSWERED_MAX_MS for its data): the one reason, several reasons at once — none
   * named; null — nothing. A page waiting for its data is still drawing it: the same reason, the same words.
   */
  waiting(now: number): Waiting | null {
    const waits = (t: number | null, max = CATCHUP_MAX_MS) => t !== null && now - t < max;
    const reasons = new Map<string, Extract<Waiting, { side: Side }>>();
    const add = (side: Side, why: "step" | "ahead" | "loading") =>
      reasons.set(`${side} ${why}`, { side, why });
    for (const s of this.steps.values()) if (waits(s.at)) add(s.side, "step");
    for (const [act, s] of this.told) if (!this.steps.has(act) && waits(s.at)) add(s.side, "ahead");
    for (const side of SIDES) {
      if (waits(this.ahead[side])) add(side, "ahead");
      if (waits(this.loading[side])) add(side, "loading");
      if (waits(this.unanswered[side], UNANSWERED_MAX_MS)) add(side, "loading");
    }
    if (reasons.size > 1) return { side: null, why: "several" };
    return [...reasons.values()][0] ?? null;
  }

  /**
   * The versions whose newest snapshot still says it is drawing its page (`loading`) or waiting for its data
   * (`unanswered`), for at most PAGE_LOAD_MAX_MS from the first such snapshot. The list stops holding sooner (CATCHUP_MAX_MS):
   * a page slow to draw — a dev server compiling the route, a board that never goes quiet — is on the list by then, and
   * what a version has not drawn yet is no «removed in branch» (Screen.drawingNow).
   */
  undrawn(now: number): Side[] {
    const young = (t: number | null) => t !== null && now - t < PAGE_LOAD_MAX_MS;
    return SIDES.filter((side) => young(this.loading[side]) || young(this.unanswered[side]));
  }

  /** Some version has not caught up. */
  behind(now: number): boolean {
    return this.waiting(now) !== null;
  }
}
