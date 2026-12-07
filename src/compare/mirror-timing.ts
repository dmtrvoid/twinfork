// How long a repeated step took: from the person's event in the leading version to
// the event dispatched in the other one. Three marks of the clock per step — the event (`t0`, the leader's agent),
// the `perform` reaching the other agent, the dispatch there — and the moment the portal heard of the action between
// the first two, so the share of every leg shows (the action window of the leader, the hop, the search for the target,
// the dispatch). Only measured, nothing is decided from it. All the marks are `Date.now()` of the version that took
// them: the same wall clock in every frame of one window.

import type { PerformMarks } from "./protocol.js";
import type { Step } from "./steps.js";

/**
 * What kind of repeat it was, for its own row (the goal — 50 / 100 ms — is the «same page» row):
 * - `same-page` — a click or a key that left the page where it was, the target in B at once;
 * - `after-nav` — the step led the leader to another address;
 * - `waited-b` — B had to wait for its target (it was still loading, or behind): the catch-up case;
 * - `waited` — the leader's target was newer than its snapshot (`action.waited`);
 * - `input` — text typed into a field.
 */
export type TimingKind = "same-page" | "after-nav" | "waited-b" | "waited" | "input";

/** What the portal knows of the leader's step when it repeats it. */
export interface Lead {
  type: Step["type"];
  /** The person's event in the leader. */
  t0: number;
  /** The portal took the action up. */
  seen: number;
  waited: boolean;
  navTo: string | null;
}

export interface MirrorSample {
  kind: TimingKind;
  /** The repeat's act. */
  act: number;
  t0: number;
  seen: number;
  arrived: number;
  found: number;
  sent: number;
}

/**
 * The window property the portal keeps the samples at, for the tutorial's browser to read (not part of the screen's state),
 * and its type: one declaration for both sides.
 */
export const MIRROR_TIMING_GLOBAL = "__twinforkMirrorTiming";
export type MirrorTimingGlobal = { [MIRROR_TIMING_GLOBAL]?: () => readonly MirrorSample[] };

/** A click, a key or typing is measured; a scroll, a pause, a jump by address or an answer rule is no event of the person. */
const MEASURED: ReadonlySet<Step["type"]> = new Set(["click", "key", "input"]);

export function kindOf(lead: Lead, marks: PerformMarks): TimingKind | null {
  if (!MEASURED.has(lead.type)) return null;
  if (lead.type === "input") return "input";
  if (lead.waited) return "waited";
  if (marks.waits > 0) return "waited-b";
  return lead.navTo ? "after-nav" : "same-page";
}

/** The sample of a repeat that was done, or null: not a measured step, or the agent took no marks. */
export function sampleOf(
  act: number,
  lead: Lead,
  marks: PerformMarks | undefined,
): MirrorSample | null {
  if (!marks) return null;
  const kind = kindOf(lead, marks);
  if (!kind) return null;
  const { arrived, found, sent } = marks;
  return { kind, act, t0: lead.t0, seen: lead.seen, arrived, found, sent };
}

/** Samples kept: a review does not run long enough to fill it, a long one does not grow without end. */
const KEEP = 1000;

export class MirrorTimingLog {
  private all: MirrorSample[] = [];

  record(act: number, lead: Lead, marks: PerformMarks | undefined) {
    const s = sampleOf(act, lead, marks);
    if (!s) return;
    this.all.push(s);
    if (this.all.length > KEEP) this.all.shift();
  }

  samples(): readonly MirrorSample[] {
    return this.all;
  }
}
