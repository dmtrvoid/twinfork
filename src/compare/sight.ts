// Whether the person sees the place a way led to. A snapshot says only that an element has a box: not whether the page could be
// scrolled to it, nor what lies over it then. So each version that has the place brings it into view and looks (src/agent/
// pointing.ts, `sight`), and «shown» is said by that. Pure: the session carries its commands.
import { SHOW_PLACE_WAIT_MS, SIGHT_WAIT_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { Command } from "./engine.js";
import type { AgentMessage, Rect, Sight } from "./protocol.js";

/** Where to look in a version; `at` — it lacks the element, which would stand there in `look`. */
export interface Aim {
  look: Anchor;
  at?: Rect;
}
export type Aims = Record<Side, Aim | null>;

const SIGHTS: readonly unknown[] = ["seen", "hidden", "absent"] satisfies Sight[];

export class Sighting {
  private asks = 0;
  private going: {
    n: number;
    /** What was asked, to tell another aim by. */
    key: string;
    said: Partial<Record<Side, Sight | null>>;
    until: number;
  } | null = null;

  /**
   * `anew` — a new look; else the one going on, asked again only if it is to look elsewhere now: one version came before the
   * other, and what differs in the place was not known yet.
   */
  begin(aims: Aims, now: number, anew: boolean): Command[] {
    const key = JSON.stringify([aims.base, aims.branch]);
    if (!anew && this.going?.key === key) return [];
    const n = ++this.asks;
    const said: Partial<Record<Side, Sight | null>> = {};
    this.going = { n, key, said, until: now + SIGHT_WAIT_MS };
    return SIDES.flatMap((side): Command[] => {
      const aim = aims[side];
      if (!aim) return [];
      // A version without the element is only brought to where it would stand.
      if (!aim.at) said[side] = null;
      const step = { type: "wait", target: aim.look } as const;
      const at = aim.at ? { at: aim.at } : {};
      return [{ side, msg: { type: "sight", n, step, timeoutMs: SHOW_PLACE_WAIT_MS, ...at } }];
    });
  }

  said(side: Side, m: Extract<AgentMessage, { type: "sighted" }>) {
    const g = this.going;
    if (g && m.n === g.n && g.said[side] === null && SIGHTS.includes(m.sight))
      g.said[side] = m.sight;
  }

  /** The document it was looked for in is gone. */
  hello(side: Side) {
    if (this.going?.said[side] === null) this.going.said[side] = "absent";
  }

  /**
   * What the versions said; null — still looking. Seen in one is seen: that the other covers it, or has none, is a difference
   * the person sees.
   */
  result(now: number): Sight | null {
    const g = this.going;
    if (!g) return "absent";
    const all = Object.values(g.said);
    if (all.includes("seen")) return "seen";
    if (all.includes(null) && now < g.until) return null;
    return all.includes("hidden") ? "hidden" : "absent";
  }
}
