// The place of a change kept in sight while the portal stands over the lower part of the versions' windows (the strip of its
// code): each page brings the place into the room left, and says where it stands then (src/agent/agent.ts, `uncover`); what a
// page cannot scroll that far the portal moves out itself, by the same numbers (geometry.ts `aboveStrip`). Pure: the session
// carries its commands and its view.
import { SHOW_PLACE_WAIT_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { Command } from "./engine.js";
import type { Place } from "./look-entry.js";
import type { AgentMessage, Rect } from "./protocol.js";

export interface UncoverAsk {
  /** What to keep in sight; null — nothing is known to look at: only the room is said, for what a show will bring there. */
  place: Place | null;
  /** The px of each window that show. */
  rooms: Record<Side, number>;
}

/** Where the place stands in each window, CSS px; null — not there, or not told yet. */
export type Uncovered = Record<Side, Rect | null>;

const NOWHERE: Uncovered = { base: null, branch: null };
/** A room that changed by less moves nothing. */
const NEAR_PX = 8;

const isRect = (r: unknown): r is Rect => {
  const { x, y, w, h } = (r ?? {}) as Record<string, unknown>;
  return [x, y, w, h].every((v) => typeof v === "number" && Math.abs(v) < 1e6);
};

export class Uncovering {
  private asked: UncoverAsk | null = null;
  private asks = 0;
  /** Null — nothing stands over the windows. */
  view: Uncovered | null = null;

  /** `find` — the place as this version has it; null — it has none. */
  ask(next: UncoverAsk | null, find: (side: Side, place: Place) => Anchor | null): Command[] {
    const was = this.asked;
    if (!next) {
      this.asked = null;
      this.view = null;
      return was ? SIDES.map((side) => ({ side, msg: { type: "uncover-off" } })) : [];
    }
    const near = SIDES.every((s) => Math.abs((was?.rooms[s] ?? -1e9) - next.rooms[s]) < NEAR_PX);
    const same = JSON.stringify(was?.place) === JSON.stringify(next.place);
    if (was && near && same) return [];
    this.asked = next;
    this.asks++;
    // The same place in another room stays where it is until the page says anew.
    this.view = same && this.view ? this.view : NOWHERE;
    return SIDES.map((side) => this.say(side, next.place && find(side, next.place)));
  }

  private say(side: Side, target: Anchor | null): Command {
    const room = this.asked?.rooms[side] ?? 0;
    const step = target && ({ type: "wait", target } as const);
    const msg = { type: "uncover", n: this.asks, step, room, timeoutMs: SHOW_PLACE_WAIT_MS };
    return { side, msg } as Command;
  }

  /** Another document in the version: it knows of no room yet, and the place stood in the one that is gone. */
  hello(side: Side): Command[] {
    if (!this.asked) return [];
    if (this.view) this.view = { ...this.view, [side]: null };
    // Asked for again in the next one, the place is a new ask.
    this.asked = { ...this.asked, place: null };
    return [this.say(side, null)];
  }

  said(side: Side, m: Extract<AgentMessage, { type: "uncovered" }>) {
    if (!this.asked || !this.view || m.n !== this.asks) return;
    this.view = { ...this.view, [side]: isRect(m.rect) && m.rect.w > 0 ? m.rect : null };
  }
}
