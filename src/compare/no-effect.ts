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
import type { PageDiff } from "./types.js";

/**
 * What the screen shows of the difference: equal marks — the same differences. By what the items say, not their ids: an id
 * is of one snapshot's nodes.
 */
export function screenMark(diff: PageDiff, paths: Record<Side, string | null>): string {
  return JSON.stringify([
    diff.state,
    paths.base,
    paths.branch,
    diff.items.map((i) => [i.kind, i.label, i.detail ?? ""]),
  ]);
}

export class NoEffectProof {
  /** The screen's mark at the leader's latest early word of a step, by its `t0`. */
  private told: { t0: number; mark: string } | null = null;
  /** The version whose page after its step window is still to come: its action was heard, its snapshot not yet. */
  private awaiting: Record<Side, boolean> = { base: false, branch: false };
  /** A click of no effect in one version, held until the screen after the step is known; `before` — the screen at its early word. */
  private held: { r: Mirrored; before: string } | null = null;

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
    const x = r.diverged?.markupOnly ? noEffectOf(r.said) : undefined;
    if (!x || this.told?.t0 !== x.t0) return false;
    // One at a time: a newer one comes after the person's next step, and the older is released by then.
    this.held = { r, before: this.told.mark };
    this.told = null;
    return true;
  }

  /**
   * With both pages after the step in, a held report is said only when the screen (`mark`, read only then) differs from
   * before the step; dropped otherwise. Still awaiting a page — held on, nothing said.
   */
  decide(mark: () => string): Mirrored | undefined {
    const h = this.held;
    if (!h || this.awaiting.base || this.awaiting.branch) return undefined;
    this.held = null;
    return mark() === h.before ? undefined : h.r;
  }

  /** The person's next step, or a new document (the step led away): what is held is said, as before this rule. */
  release(): Mirrored | undefined {
    const h = this.held;
    this.held = null;
    return h?.r;
  }
}

function noEffectOf(said: readonly StepReport[]) {
  return said.find(
    (x): x is Extract<StepReport, { kind: "step" | "values" }> =>
      x.kind === "step" && x.noEffect === true,
  );
}
