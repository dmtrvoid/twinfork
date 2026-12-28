// The place of a change, said to the portal while it shows it: the window goes out round the element (compare/showing.ts), so
// the portal has to know where it stands, all the time it is shown. The element is the one a step would be done on, found by
// the performer's own rule; it is brought into view, told once it stands still, and told again whenever it moves. Nothing is
// drawn on the page and nothing is done to it but the scroll. A press of the person's meanwhile is told at once.
import { HELD_KEYS } from "../compare/keytable.js";
import type { AgentMessage, Drawn, PortalMessage, Rect, Sight } from "../compare/protocol.js";
import type { Step } from "../compare/steps.js";
import { clip } from "../text/labels.js";
import { DRAWN_STILL_MS, DRAWN_WAIT_MS, SHOW_NAME_MAX, SIGHT_LOOK_MS } from "../text/rules.js";
import { mostlyClear } from "./covered.js";
import { drawnText, parentOf } from "./dom.js";
import { drawnOf } from "./drawn.js";

export interface PointingHost {
  post(m: AgentMessage): void;
  /** The element the step would be done on, once there; null — not by the deadline. */
  find(step: Step, timeoutMs: number): Promise<Element | null>;
  /** Into view — `at`, a place in it from where its content starts, if named; settled once the page stopped moving for it. */
  bring(el: Element, centre: boolean, at?: Rect): Promise<void>;
}

/** A box smaller than this either way shows nothing: a checkbox kept out of sight, an editor's own field. */
const SEEN_PX = 6;
/** An element that never stands still is told where it is after this long. */
const STILL_LIMIT_MS = 600;
/** The app drew the element anew: its next copy is looked for this long. */
const AGAIN_MS = 500;
/** An element not seen yet is looked at again this often. */
const SIGHT_EACH_MS = 50;

const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** What the person sees of `el`: itself, or — kept out of sight by the page — its label, the editor it types into, what holds it. */
export function seenOf(el: Element): Element {
  const big = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.width >= SEEN_PX && r.height >= SEEN_PX && getComputedStyle(e).opacity !== "0";
  };
  if (big(el)) return el;
  const label = el instanceof HTMLInputElement ? [...(el.labels ?? [])].find(big) : undefined;
  if (label) return label;
  const drawn = drawnText(el);
  for (let p: Element | null = drawn && drawn !== el ? drawn : parentOf(el); p; p = parentOf(p))
    if (big(p)) return p;
  return el;
}

/** The part of `el` on screen: its box, less what the boxes round it scroll or clip away. Null — nothing of it is. */
export function shownRect(el: Element): Rect | null {
  const r = el.getBoundingClientRect();
  let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
  let { position } = getComputedStyle(el);
  for (let p = parentOf(el); p && p !== document.documentElement; p = parentOf(p)) {
    // Fixed to the window: no box on the way up clips it.
    if (position === "fixed") break;
    const s = getComputedStyle(p);
    position = s.position;
    // The body's own overflow is the window's.
    if (p === document.body || (s.overflowX === "visible" && s.overflowY === "visible")) continue;
    const b = p.getBoundingClientRect();
    [left, right] = [Math.max(left, b.left), Math.min(right, b.right)];
    [top, bottom] = [Math.max(top, b.top), Math.min(bottom, b.bottom)];
  }
  [left, right] = [Math.max(left, 0), Math.min(right, innerWidth)];
  [top, bottom] = [Math.max(top, 0), Math.min(bottom, innerHeight)];
  return right > left && bottom > top
    ? { x: left, y: top, w: right - left, h: bottom - top }
    : null;
}

/** The person sees `el` where it stands now: enough of it is on screen, and nothing of the page lies over most of that. */
export function isSeen(el: Element): boolean {
  const [box, on] = [el.getBoundingClientRect(), shownRect(el)];
  const enough =
    !!on && on.w >= Math.min(SEEN_PX, box.width) && on.h >= Math.min(SEEN_PX, box.height);
  return enough && mostlyClear(el, on);
}

/** The element's own words for the caption: its label, its heading, else the first line of its text. */
export function wordsOf(el: Element): string {
  const own =
    el.getAttribute("aria-label") ??
    el.querySelector("h1,h2,h3,h4,h5,h6")?.textContent ??
    (el instanceof HTMLElement ? el.innerText : el.textContent) ??
    "";
  const line = own.split("\n").find((x) => x.trim()) ?? "";
  return clip(line.replace(/\s+/g, " ").trim(), SHOW_NAME_MAX);
}

const keyOf = (r: Rect | null) =>
  r ? [r.x, r.y, r.w, r.h].map((v) => Math.round(v * 2)).join(" ") : "";

export class Pointing {
  /** What is pointed at now; a new object for each ask, so a late answer knows it is late. */
  private now: { n: number } | null = null;
  /** The last `sight` asked for: an earlier one answers no more. */
  private sought = 0;

  /** A press kept from the page ends what is pointed at, as any press does; false — nothing is. */
  ends(): boolean {
    if (!this.now) return false;
    this.off();
    this.host.post({ type: "point-over" });
    return true;
  }

  constructor(private host: PointingHost) {
    const over = (e: Event) => {
      const key = e instanceof KeyboardEvent ? e.key : undefined;
      if (!e.isTrusted || !this.now || (key && HELD_KEYS.has(key))) return;
      this.off();
      this.host.post({ type: "point-over", ...(key ? { key } : {}) });
    };
    for (const type of ["pointerdown", "keydown"] as const)
      addEventListener(type, over, { capture: true, passive: true });
  }

  off() {
    this.now = null;
  }

  /**
   * The element brought into view, and whether it is seen there. What lies over it may be on its way out: it is looked at until
   * it is seen, for `SIGHT_LOOK_MS`. By the clock, not by frames: a tab out of sight draws none, and is asked too.
   */
  async sight(m: Extract<PortalMessage, { type: "sight" }>) {
    this.sought = m.n;
    const say = (sight: Sight) => this.host.post({ type: "sighted", n: m.n, sight });
    let found = await this.host.find(m.step, m.timeoutMs);
    if (this.sought !== m.n) return;
    if (m.at) return void (found && this.host.bring(found, true, m.at));
    if (!found) return say("absent");
    await this.host.bring(seenOf(found), true);
    const since = performance.now();
    while (this.sought === m.n) {
      if (!found.isConnected) {
        found = await this.host.find(m.step, AGAIN_MS);
        if (!found) return say("absent");
        await this.host.bring(seenOf(found), true);
      }
      if (isSeen(seenOf(found))) {
        say("seen");
        return this.tellDrawn(m.n, seenOf(found));
      }
      if (performance.now() - since > SIGHT_LOOK_MS) return say("hidden");
      await new Promise((done) => setTimeout(done, SIGHT_EACH_MS));
    }
  }

  /** How the place seen is drawn, once it stood still; null — it does not, or it left the page. */
  private async tellDrawn(n: number, el: Element) {
    const since = performance.now();
    let was = "";
    let drawn: Drawn | null = null;
    while (performance.now() - since < DRAWN_WAIT_MS && el.isConnected) {
      const now = drawnOf(el);
      const key = JSON.stringify(now);
      if (now && key === was) {
        drawn = now;
        break;
      }
      was = key;
      await new Promise((done) => setTimeout(done, DRAWN_STILL_MS));
      if (this.sought !== n) return;
    }
    this.host.post({ type: "sighted", n, sight: "seen", drawn });
  }

  async point(m: Extract<PortalMessage, { type: "point" }>) {
    const mine = { n: m.n };
    this.now = mine;
    const mineStill = () => this.now === mine;
    let found = await this.host.find(m.step, m.timeoutMs);
    if (!mineStill()) return;
    if (m.at) return void (found && this.host.bring(found, m.centre, m.at));
    if (!found) return this.host.post({ type: "pointed", n: m.n, rect: null });
    await this.host.bring(seenOf(found), m.centre);
    let el = seenOf(found);
    const name = wordsOf(el);
    /** What the portal was told last; null — nothing yet. */
    let said: string | null = null;
    let was = keyOf(shownRect(el));
    const since = performance.now();
    for (;;) {
      await frame();
      if (!mineStill()) return;
      if (!found.isConnected) {
        found = await this.host.find(m.step, AGAIN_MS);
        // Gone for good: the portal keeps the place it had, for the moment it is still shown.
        if (!found || !mineStill()) return;
        el = seenOf(found);
      }
      const rect = shownRect(el);
      const at = keyOf(rect);
      const still = at === was;
      was = at;
      // First told once it is seen and stands still (a page that slides in); told already — it is followed as it goes.
      const waits = said === null && performance.now() - since < STILL_LIMIT_MS;
      if (at === said || (waits && (!rect || !still))) continue;
      said = at;
      this.host.post({ type: "pointed", n: m.n, rect, ...(name ? { name } : {}) });
    }
  }
}
