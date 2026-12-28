// The place of a change shown by the window going out round it: what the window is out for now, and when it comes back. Two
// kinds: a step of the slow show, pointed at before it is taken, and the place the show brought to. The agents say where the
// element stands (src/agent/pointing.ts), this says how long each part lasts, the portal draws it (ShowGlass.tsx).
// One show is one going out: a step taken, the glass only thins till the next place is found, and closes in on it from there.
// The window is clear whenever `view` is null, and every showing ends by the clock here: no message that never comes, no page
// that went away can leave it out. Pure: the session (session.ts) carries its commands and its view.
import { clip } from "../text/labels.js";
import {
  SHOW_BETWEEN_MS,
  SHOW_BREATH_MS,
  SHOW_CLOSE_MS,
  SHOW_HOLD_MS,
  SHOW_NAME_MAX,
  SHOW_PLACE_WAIT_MS,
  SHOW_READ_MS,
  SHOW_REST_MS,
  SHOW_SIDE_WAIT_MS,
  SHOW_TAP_MS,
  STEP_TIMEOUT_MS,
} from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import type { Command } from "./engine.js";
import type { AgentMessage, Rect } from "./protocol.js";
import type { Step } from "./steps.js";

/** What the window goes out round. */
export interface Shown {
  /** `step` — a step of the slow show, before it is taken; `place` — what the show brought to. */
  kind: "step" | "place";
  /** What to look for in each version, its target named there; null — not in that version. */
  look: Record<Side, Step | null>;
  /** A version without it: brought to where it would stand (`Aim.at`), and asked nothing. */
  beside?: Partial<Record<Side, { step: Step; at: Rect }>>;
  /** Of a step: its number among the change's steps, and how many they are. */
  at: number;
  of: number;
}

export interface ShowingView {
  kind: Shown["kind"];
  /**
   * `look` — the agents look for it, the window is clear; `on` — out round it; `tap` — the mark presses; `between` — the step is
   * taken: still a little dim, until the next place is gone out round; `out` — coming back.
   */
  phase: "look" | "on" | "tap" | "between" | "out";
  /** Where it stands in each version's window, CSS px; null — not there. */
  rects: Record<Side, Rect | null>;
  /** The element's own words, as the page has them; null — none. */
  name: string | null;
  /** Base was asked and has no such element. */
  branchOnly: boolean;
  step: Step | null;
  at: number;
  of: number;
}

type Pointed = Extract<AgentMessage, { type: "pointed" }>;

interface Going {
  n: number;
  shown: Shown;
  view: ShowingView;
  /** What each version said: null — nothing yet. */
  found: Record<Side, boolean | null>;
  /** When the agents were asked, and when the first of them had it. */
  asked: number;
  first: number | null;
  /** The phase's end. */
  until: number;
}

/** The step just taken, as the window still shows it. */
interface Left {
  view: ShowingView;
  /** The next place is gone out round no sooner. */
  next: number;
  /** The phase's end. */
  until: number;
}

/**
 * What the clock brought: `step` — the step pointed at is to be taken now, `lacking` — the versions that were looked through
 * and have no such element; `rest` — the person's press in the page was no step of theirs: the rest goes on.
 */
export interface Tick {
  cmds: Command[];
  act: "step" | "rest" | null;
  lacking: Side[];
}
const NOTHING: Tick = { cmds: [], act: null, lacking: [] };

/** A box a page's own code could say: finite, of a window's size. */
const isRect = (r: unknown): r is Rect => {
  const { x, y, w, h } = (r ?? {}) as Record<string, unknown>;
  return [x, y, w, h].every((v) => typeof v === "number" && Math.abs(v) < 1e6);
};

export class Showing {
  private going: Going | null = null;
  private left: Left | null = null;
  private asks = 0;
  /** The person pressed in the page: the rest of the show waits until then, for what the press was. */
  private rests: number | null = null;

  get view(): ShowingView | null {
    return this.left?.view ?? this.going?.view ?? null;
  }
  /** What is pointed at now; null — nothing: the next place may be. */
  get points(): Shown["kind"] | null {
    return this.going?.shown.kind ?? null;
  }
  /** The show waits for what the person's press in the page was. */
  get resting(): boolean {
    return this.rests !== null;
  }

  /** The clock is to be asked then; null — nothing is shown. */
  get wakesAt(): number | null {
    if (this.rests !== null) return this.rests;
    const ends = [this.going, this.left].flatMap((x) => (x ? [x.until] : []));
    return ends.length ? Math.min(...ends) : null;
  }

  begin(shown: Shown, now: number): Command[] {
    const cleared = this.pointOff();
    this.rests = null;
    const n = ++this.asks;
    this.going = {
      n,
      shown,
      view: {
        kind: shown.kind,
        phase: "look",
        rects: { base: null, branch: null },
        name: null,
        branchOnly: false,
        step: shown.kind === "step" ? shown.look.branch : null,
        at: shown.at,
        of: shown.of,
      },
      found: {
        base: shown.look.base ? null : false,
        branch: shown.look.branch ? null : false,
      },
      asked: now,
      first: null,
      until: now + (shown.kind === "step" ? STEP_TIMEOUT_MS : SHOW_PLACE_WAIT_MS),
    };
    return [...cleared, ...this.ask(SIDES)];
  }

  private ask(sides: readonly Side[]): Command[] {
    const g = this.going;
    if (!g) return [];
    return sides.flatMap((side): Command[] => {
      const step = g.shown.look[side];
      const centre = g.shown.kind === "place";
      const msg = { type: "point", n: g.n, timeoutMs: STEP_TIMEOUT_MS, centre } as const;
      if (step) return [{ side, msg: { ...msg, step } }];
      const beside = g.shown.beside?.[side];
      return beside ? [{ side, msg: { ...msg, ...beside } }] : [];
    });
  }

  /** The window is back at once. */
  end(): Command[] {
    this.left = null;
    this.rests = null;
    return this.pointOff();
  }

  /** No place comes after the step taken: what is left of the dimness goes, in its time. */
  fade(now: number) {
    if (this.left?.view.phase === "between") this.left.until = Math.min(this.left.until, now);
  }

  private pointOff(): Command[] {
    const g = this.going;
    this.going = null;
    if (!g) return [];
    return SIDES.filter((side) => g.shown.look[side]).map((side) => ({
      side,
      msg: { type: "point-off" },
    }));
  }

  /** The window is back, and the next step waits a moment: the person pressed in the page, what it was is not told yet. */
  rest(now: number): Command[] {
    const cleared = this.end();
    this.rests = now + SHOW_REST_MS;
    return cleared;
  }

  /** The document the place stood in is gone. A step is looked for anew in the next one, within the time it has. */
  hello(side: Side): Command[] {
    const g = this.going;
    if (!g?.shown.look[side]) return [];
    if (g.shown.kind === "place") return this.end();
    g.found[side] = null;
    g.view = { ...g.view, phase: "look", rects: { ...g.view.rects, [side]: null } };
    g.first = null;
    g.until = g.asked + STEP_TIMEOUT_MS;
    return this.ask([side]);
  }

  pointed(side: Side, m: Pointed, now: number) {
    const g = this.going;
    if (!g || m.n !== g.n || !g.shown.look[side]) return;
    const rect = isRect(m.rect) && m.rect.w > 0 && m.rect.h > 0 ? m.rect : null;
    // Shown already: an element that left the page keeps the place it had until the window is back.
    if (!rect && g.found[side]) return;
    g.found[side] = !!rect;
    const name = side === "branch" && typeof m.name === "string" && m.name.trim();
    g.view = {
      ...g.view,
      rects: { ...g.view.rects, [side]: rect },
      ...(name ? { name: clip(name.trim(), SHOW_NAME_MAX) } : {}),
      // Base was late: it has the element after all.
      ...(side === "base" && rect ? { branchOnly: false } : {}),
    };
    if (g.view.phase !== "look") return;
    if (rect && g.first === null) {
      g.first = now;
      g.until = Math.min(g.until, now + SHOW_SIDE_WAIT_MS);
    }
    if (g.found.base !== null && g.found.branch !== null) g.until = now;
  }

  /** The clock: the next phase, or what the show is to do now (`Tick`). */
  tick(now: number): Tick {
    if (this.rests !== null) {
      if (now < this.rests) return NOTHING;
      this.rests = null;
      return { ...NOTHING, act: "rest" };
    }
    this.thin(now);
    const g = this.going;
    if (!g || now < g.until) return NOTHING;
    const { kind } = g.shown;
    // Base has been looked through all the time the step was shown; the branch only once it said so itself.
    const lacking = SIDES.filter(
      (side) =>
        g.shown.look[side] && (g.found[side] === false || (side === "base" && !g.found.base)),
    );
    const over = (): Tick => ({
      cmds: this.pointOff(),
      act: kind === "place" ? null : "step",
      lacking,
    });
    const phase = (to: ShowingView["phase"], ms: number): Tick => {
      g.view = { ...g.view, phase: to };
      g.until = now + ms;
      return NOTHING;
    };
    switch (g.view.phase) {
      case "look": {
        // Nothing to go out round: a step is taken all the same — it says itself where it stopped.
        if (!g.found.branch && (kind === "step" || !g.found.base)) {
          if (kind === "place") this.fade(now);
          return over();
        }
        // The page is still being seen to change by the step before.
        if (this.left && now < this.left.next) {
          g.until = this.left.next;
          return NOTHING;
        }
        this.left = null;
        g.view = { ...g.view, branchOnly: kind === "step" && lacking.includes("base") };
        return phase("on", kind === "step" ? SHOW_READ_MS : SHOW_CLOSE_MS + SHOW_HOLD_MS);
      }
      case "on":
        return kind === "step" ? phase("tap", SHOW_TAP_MS) : phase("out", SHOW_CLOSE_MS);
      case "tap":
        this.left = {
          view: { ...g.view, phase: "between" },
          next: now + SHOW_BREATH_MS,
          until: now + SHOW_BETWEEN_MS,
        };
        return over();
      default:
        return over();
    }
  }

  /** The clock of the step taken: it is let go, whatever is or is not found after it. */
  private thin(now: number) {
    const l = this.left;
    if (!l || now < l.until) return;
    this.left =
      l.view.phase === "out"
        ? null
        : { ...l, view: { ...l.view, phase: "out" }, until: now + SHOW_CLOSE_MS };
  }
}
