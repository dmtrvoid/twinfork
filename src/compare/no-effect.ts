// A click of no effect in one version («Action removed in branch», «New action in branch») is an item only when it left
// something on the screen: the versions' pages after the step differ in a way they did not before it. The agent's
// «the click did something» is «the page changed in the step's 150 ms window» — and a page's own timer (a carousel, a
// blinking caret) changes it too, in one version's window and not in the other's, the other's window starting later by the
// repeat's way over (six such items on identical versions were seen). What
// differs after the step is what tells a click that did something from a timer that ticked in its window: with nothing
// new, the item is not said and the versions are not taken as diverged. Pure: the session hands it the screen's marks
// and the messages' order.
import type { Side } from "../types.js";
import type { Mirrored, StepReport } from "./mirroring.js";
import type { DiffItem, PageDiff } from "./types.js";

/**
 * What the screen shows of the difference: equal marks — the same differences. By what the items say, not their ids: an id
 * is of one snapshot's nodes.
 */
export function screenMark(
  diff: PageDiff,
  paths: Record<Side, string | null>,
  /** Items that tell nothing of the click (the state of the press, `press-state.ts`): not in the mark. */
  quiet: (it: DiffItem) => boolean = () => false,
): string {
  return JSON.stringify([
    diff.state,
    paths.base,
    paths.branch,
    diff.items.filter((i) => !quiet(i)).map((i) => [i.kind, i.label, i.detail ?? ""]),
  ]);
}

/** How long after the pages of the step the screen is watched for a click's late effect (`NoEffectProof.decide`). */
const LATE_MS = 2000;

export class NoEffectProof {
  /** The screen's mark at the leader's latest early word of a step, by its `t0`. */
  private told: { t0: number; mark: string } | null = null;
  /** The version whose page after its step window is still to come: its action was heard, its snapshot not yet. */
  private awaiting: Record<Side, boolean> = { base: false, branch: false };
  /** A click of no effect in one version, held until the screen after the step is known; `before` — the screen at its early word. */
  private held: {
    r: Mirrored;
    before: string;
    /** A click not repeated there: its effect in the leader may draw after the page of its window (`LATE_MS`). */
    late: boolean;
    /** The pages after the step showed the screen as before it; watched for a late change until then (0 — not yet). */
    until: number;
  } | null = null;

  /** The leader told a step at its event: the screen before it. */
  step(t0: number, mark: string) {
    this.told = { t0, mark };
  }

  /** The leader's step window closed: its page after the step follows (the agent publishes it right after). */
  closed(side: Side) {
    this.awaiting[side] = true;
  }

  /** A snapshot of `side`: its page after the step, if one was awaited. */
  snapshot(side: Side) {
    this.awaiting[side] = false;
  }

  /**
   * What mirroring reported: held when it is a click of no effect in one version whose screen before is known; false —
   * not held, the caller goes on with it.
   */
  hold(r: Mirrored): boolean {
    // A navigation or a request is the click's own doing, and what it brings may draw after the step's snapshot.
    const x = r.diverged?.markupOnly ? provenOf(r) : undefined;
    if (!x || this.told?.t0 !== x.t0) return false;
    // One at a time: a newer one comes after the person's next step, and the older is released by then.
    this.held = { r, before: this.told.mark, late: x.noEffect !== true, until: 0 };
    this.told = null;
    return true;
  }

  /**
   * With both pages after the step in, a held report is said only when the screen (`mark`, read only then) differs from
   * before the step; dropped otherwise. Still awaiting a page — held on, nothing said.
   */
  decide(mark: (r: Mirrored) => string, now = 0): Mirrored | undefined {
    const h = this.held;
    if (!h || this.awaiting.base || this.awaiting.branch) return undefined;
    if (mark(h.r) !== h.before) {
      this.held = null;
      return h.r;
    }
    // A click that did something in the leader (the other version did not repeat it): the page of its window may come
    // before the leader's render of it (a row opened in the tutorial's «Identical buttons»), so the screen is watched a
    // moment longer — a change in it is the click's, an unchanged one proves the click showed nothing new.
    if (h.late && (h.until === 0 || now < h.until)) {
      if (h.until === 0) h.until = now + LATE_MS;
      return undefined;
    }
    this.held = null;
    return undefined;
  }

  /** The person's next step, or a new document (the step led away): what is held is said, as before this rule. */
  release(): Mirrored | undefined {
    const h = this.held;
    this.held = null;
    // Already found to show nothing new (and only watched on for a late change): nothing to say.
    return h && h.until === 0 ? h.r : undefined;
  }
}

/**
 * The step report a held click is said by: the click of no effect in one version, or the one the other version did not
 * repeat (alike elements it cannot tell apart, a hidden one) — «base did not repeat it» is as false as «did nothing» when the
 * page shows the same after the step in both.
 */
function provenOf(r: Mirrored) {
  const unrepeated = r.diverged?.unrepeated !== undefined && !r.diverged.missing;
  return r.said.find(
    (x): x is Extract<StepReport, { kind: "step" | "values" }> =>
      x.kind === "step" && (x.noEffect === true || (unrepeated && !x.noElement)),
  );
}
