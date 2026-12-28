// Whether a snapshot shows a state the person's pointer or focus brought here (or their repeat from the
// other version). What it decides: a toast only one version shows is kept, what a hover drew goes with the pointer
// (src/compare/fading.ts); and a component drawn by a hover alone is on no screen a route reaches (`take`, `DrawnModules`), one
// that came with a scroll or on a timer is. Cause and effect are told by the clock, there is nothing else to tell them by: the change came
// right after the pointer or the focus moved, with no step between. The page as it opens is no hover's, as there: a
// route starts anew from its first snapshot, and the page still drawing from its first snapshot without `loading`.
// Nor is a hover's what the page was fetching when the pointer moved (the hand moves on after a click, the answer comes a
// moment later), nor another screen in the place of this one: mistaken for a hover's, a whole screen had no items under
// the pointer («the item vanishes as soon as I look at it»). Nor what the page asks for as it is scrolled: the rows go under a
// still pointer, and the next ones come of the scroll.
import { fingerprint } from "../compare/compared.js";
import type { Snapshot } from "../compare/protocol.js";
import { HOVER_CAUSE_MS, HOVER_SHOWN_MS } from "../text/rules.js";

type Published = Pick<
  Snapshot,
  "path" | "login" | "truncated" | "uncompared" | "nodes" | "loading"
>;

/**
 * What a snapshot shows, for the components it drew: `kept` — the page itself; `hover` — what the pointer or the focus brought;
 * `beside` — a hover's still, and the page has changed by itself meanwhile (rows came, a timer rang): what is new is the page's.
 */
export type ShownBy = "kept" | "hover" | "beside";

export class HoverStates {
  /** When the pointer or the focus last moved here. */
  private touched = -Infinity;
  /** It was a scroll that brought another element under the still pointer. */
  private byScroll = false;
  /** The page changed not of it, no snapshot taken since. */
  private apart = false;
  /** What the snapshots since the last `take` show; null — there was none. */
  private shown: ShownBy | null = null;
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
   * it asked for before: what changes next is that answer's as likely. `byScroll` — the pointer stood still.
   */
  touch(now: number, waiting = false, byScroll = false) {
    this.touched = waiting ? -Infinity : now;
    this.byScroll = byScroll;
  }

  /** The page asks a server: right as it is scrolled — for what comes next in it, and that is the page's own. */
  asked(now: number) {
    if (!this.byScroll || now - this.touched > HOVER_CAUSE_MS) return;
    this.touched = -Infinity;
    this.caused = null;
  }

  /** The person pressed or typed here, or the portal performs a step: what comes now is the step's, the page is kept. */
  step() {
    this.touched = -Infinity;
    this.caused = null;
    this.away = false;
    this.apart = false;
  }

  /** A click comes after the pointer and the focus that led to it: what its handler does is the step's. */
  clicked() {
    this.touched = -Infinity;
  }

  /** The page changed (not a tick of a clock), its DOM or its look: a CSS transition or animation began (`PageHost.restyled`). */
  changed(now: number) {
    if (now - this.touched <= HOVER_CAUSE_MS) this.caused = now;
    else this.apart = true;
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

  /** A new snapshot goes out: true — it shows a hover's state. `posed` — the portal shows an element in one (`StatePreview`). */
  published(s: Published, now: number, posed = false): boolean {
    const came = this.caused !== null && now - this.caused <= HOVER_SHOWN_MS;
    const { apart } = this;
    this.caused = null;
    this.apart = false;
    const hovered = this.judge(s, came);
    this.note(posed ? "hover" : !hovered ? "kept" : apart && !came ? "beside" : "hover");
    return hovered || posed;
  }

  /**
   * What the snapshots since the last asking show, read together: one of the page itself makes them the page's, and a
   * hover's outweighs one beside it.
   */
  take(): ShownBy {
    const was = this.shown ?? "kept";
    this.shown = null;
    return was;
  }

  private note(by: ShownBy) {
    const was = this.shown;
    if (was === null || by === "kept" || (by === "hover" && was === "beside")) this.shown = by;
  }

  private judge(s: Published, came: boolean): boolean {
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
