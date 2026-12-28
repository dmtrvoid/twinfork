// Whether the person sees the place a way led to. A snapshot says only that an element has a box: not whether the page could be
// scrolled to it, nor what lies over it then. So each version that has the place brings it into view and looks (src/agent/
// pointing.ts, `sight`), and «shown» is said by that. Pure: the session carries its commands.
import { DRAWN_APART_PX, SHOW_PLACE_WAIT_MS, SIGHT_WAIT_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { Command } from "./engine.js";
import type { AgentMessage, Drawn, Rect, Sight } from "./protocol.js";

/** Where to look in a version; `at` — it lacks the element, which would stand there in `look`. */
export interface Aim {
  look: Anchor;
  at?: Rect;
}
export type Aims = Record<Side, Aim | null>;

const SIGHTS: readonly unknown[] = ["seen", "hidden", "absent"] satisfies Sight[];

/** A page's word: whatever came of it. */
const isDrawing = (d: Drawn | null): d is Drawn =>
  typeof d?.text === "string" &&
  typeof d.looks === "string" &&
  Array.isArray(d.boxes) &&
  d.boxes.every((v) => Number.isFinite(v));

/** Another style, another count of lines, or a line that stands elsewhere: the same words, drawn differently. */
export const drawnApart = (a: Drawn, b: Drawn): boolean =>
  a.looks !== b.looks ||
  a.boxes.length !== b.boxes.length ||
  a.boxes.some((v, i) => Math.abs(v - (b.boxes[i] ?? 0)) > DRAWN_APART_PX);

export class Sighting {
  private asks = 0;
  private going: {
    n: number;
    /** What was asked, to tell another aim by. */
    key: string;
    said: Partial<Record<Side, Sight | null>>;
    /** How the place is drawn, as each version said; absent — not said yet. */
    drawn: Partial<Record<Side, Drawn | null>>;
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
    this.going = { n, key, said, drawn: {}, until: now + SIGHT_WAIT_MS };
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
    if (g && m.n === g.n && side in g.said && m.drawn !== undefined)
      g.drawn[side] = isDrawing(m.drawn) ? m.drawn : null;
  }

  /**
   * Whether the place is drawn differently in the two versions, whatever the list says; null — not told: a version has not said it yet
   * or says nothing of it, or its text differs — that is the list's to tell, and where its lines stand follows from it.
   */
  apart(): boolean | null {
    const { base, branch } = this.going?.drawn ?? {};
    return base && branch && base.text === branch.text ? drawnApart(base, branch) : null;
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
