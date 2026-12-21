// Whether a snapshot shows a state the person's pointer or focus brought here (or their repeat from the
// other version). Another question than `PassingStates` (modules.ts), which asks about any change with no step since the
// page was drawn: a toast on a timer is passing there and no hover here; a hover after a step is kept there and a hover
// here. What it decides: a toast only one version shows is kept, what a hover drew goes with the pointer
// (src/compare/fading.ts). Cause and effect are told by the clock, there is nothing else to tell them by: the change came
// right after the pointer or the focus moved, with no step between. The page as it opens is no hover's, as there: a
// route starts anew from its first snapshot, and the page still drawing from its first snapshot without `loading`.
// Nor is a hover's what the page was fetching when the pointer moved (the hand moves on after a click, the answer comes a
// moment later), nor another screen in the place of this one: mistaken for a hover's, a whole screen had no items under
// the pointer («the item vanishes as soon as I look at it»).
import { fingerprint } from "../compare/compared.js";
import type { Snapshot } from "../compare/protocol.js";
import { HOVER_CAUSE_MS, HOVER_SHOWN_MS } from "../text/rules.js";

type Published = Pick<
  Snapshot,
  "path" | "login" | "truncated" | "uncompared" | "nodes" | "loading"
>;

export class HoverStates {
  /** When the pointer or the focus last moved here. */
  private touched = -Infinity;
  /** When the page last changed of it, no snapshot taken since. */
  private caused: number | null = null;
  /** The page is away from the last snapshot that was no hover's. */
  private away = false;
  /** That snapshot: the page is back once a snapshot equals it. */
  private kept: Published | null = null;
  private path: string | undefined;
  /** The page has been drawn since its route last changed: the first snapshot without `loading` came. */
  private drawn = false;

  /**
   * The pointer came to another element or the focus moved, here or by a repeat. `waiting` — the page waits for an answer
   * it asked for before: what changes next is that answer's as likely.
   */
  touch(now: number, waiting = false) {
    this.touched = waiting ? -Infinity : now;
  }

  /** The person pressed or typed here, or the portal performs a step: what comes now is the step's, the page is kept. */
  step() {
    this.touched = -Infinity;
    this.caused = null;
    this.away = false;
  }

  /** A click comes after the pointer and the focus that led to it: what its handler does is the step's. */
  clicked() {
    this.touched = -Infinity;
  }

  /** The page changed (not a tick of a clock), its DOM or its look: a CSS transition or animation began (`PageHost.restyled`). */
  changed(now: number) {
    if (now - this.touched <= HOVER_CAUSE_MS) this.caused = now;
  }

  /**
   * The page had its moment after the move, and `capture` takes it as it is. What only CSS changed (`:hover`, a service
   * class) moves no clock: a snapshot that comes of this capture is the move's all the same.
   */
  settled(now: number, capture: () => void) {
    if (this.touched === -Infinity) return capture();
    const was = this.caused;
    this.caused = now;
    capture();
    if (this.caused === now) this.caused = was;
  }

  /** A new snapshot goes out: true — it shows a hover's state. */
  published(s: Published, now: number): boolean {
    const came = this.caused !== null && now - this.caused <= HOVER_SHOWN_MS;
    this.caused = null;
    const anew = s.path !== this.path || !this.drawn;
    this.path = s.path;
    this.drawn = !s.loading;
    if (anew || s.loading) {
      this.away = false;
      this.kept = s;
      return false;
    }
    if (came) this.away = true;
    if (this.away && this.kept && replaced(this.kept, s)) this.away = false;
    if (this.away && this.kept && fingerprint(s) !== fingerprint(this.kept)) return true;
    this.away = false;
    this.kept = s;
    return false;
  }
}

/** Less than half of either is in the other: another screen, no hint, menu or card over this one. */
function replaced(was: Published, now: Published): boolean {
  const left = new Map<string, number>();
  const said = (n: Published["nodes"][number]) => `${n.sig}␟${n.text}␟${n.label ?? ""}`;
  for (const n of was.nodes) left.set(said(n), (left.get(said(n)) ?? 0) + 1);
  let same = 0;
  for (const n of now.nodes) {
    const k = said(n);
    const have = left.get(k) ?? 0;
    if (have > 0) same += 1;
    left.set(k, have - 1);
  }
  return same < Math.max(was.nodes.length, now.nodes.length) / 2;
}
