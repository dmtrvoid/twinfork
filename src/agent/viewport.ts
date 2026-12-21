// What the person sees of the page and where it is scrolled: the highlight the portal sends
// (drawn by the Overlay on the Page's elements), the focus that scrolls an element into view,
// and scroll following — this version's scroll is reported as an anchor element both versions
// share, and the other version's anchor is followed. Scrolls we cause ourselves are muted.
import type { AgentMessage, PortalMessage, Rect, ScrollAnchor } from "../compare/protocol.js";
import { jump, originOf, parentOf, scrolls, scrollYOf } from "./dom.js";
import type { Overlay } from "./overlay.js";
import type { Page } from "./page.js";
import { textRects } from "./text-marks.js";

type Highlight = Extract<PortalMessage, { type: "highlight" }>;

/** Heights the scroll anchor is looked for at, top down: below a header bar or two if the page pins them. */
const ANCHOR_YS = [8, 40, 100, 160, 240, 360];

/** The element or an ancestor is fixed or sticky: it does not move with the page's scroll. */
export function pinned(el: Element, by: readonly string[] = ["fixed", "sticky"]): boolean {
  for (let p: Element | null = el; p && p !== document.documentElement; p = parentOf(p)) {
    const pos = getComputedStyle(p).position;
    if (by.includes(pos)) return true;
  }
  return false;
}

/** The element's middle is past the edge of the window or of a box on the way up that scrolls or clips. */
function outOfView(el: Element): boolean {
  const r = el.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return true;
  for (let p = parentOf(el); p && p !== document.body; p = parentOf(p)) {
    const s = getComputedStyle(p);
    if (s.position === "fixed") return false;
    if (s.overflowX === "visible" && s.overflowY === "visible") continue;
    const b = p.getBoundingClientRect();
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return true;
  }
  return false;
}

/** Where `el` stands in the window — or `place`, a box measured from where the content of `el` starts (`originOf`). */
function standing(el: Element, place?: Rect): Rect {
  const r = el.getBoundingClientRect();
  if (!place) return { x: r.left, y: r.top, w: r.width, h: r.height };
  const from = originOf(el, r);
  return { x: from.x + place.x, y: from.y + place.y, w: place.w, h: place.h };
}

/**
 * The box whose scroll moves `el` (`own` — what stands in `el` itself, so its own scroll counts): none past an ancestor
 * pinned to the window or to the box — a bar stuck there stays where it is, and only what is under it would run away.
 */
function movingBox(el: Element, own: boolean): Element | null {
  for (let p: Element | null = el; p && p !== document.body; p = parentOf(p)) {
    if ((own || p !== el) && p !== document.documentElement && scrolls(p)) return p;
    const { position } = getComputedStyle(p);
    if (position === "fixed" || position === "sticky") return null;
  }
  return null;
}

/**
 * The box `el` (or its `place`) scrolls in, scrolled so that it is in the middle of what the top `high` px of the window show
 * of that box. Where the window's own scroll brought it to the middle already, the box stays.
 */
function centreInBox(el: Element, high: number, place?: Rect) {
  const box = movingBox(el, !!place);
  if (!box) return;
  const b = box.getBoundingClientRect();
  // A box wholly under the lens: the middle of the box.
  const [top, bottom] = [Math.max(0, b.top), Math.min(high, b.bottom)];
  const [from, to] = bottom > top ? [top, bottom] : [b.top, b.bottom];
  const r = standing(el, place);
  const mid = r.y + r.h / 2;
  if (Math.abs(mid - high / 2) < 1 && mid > from && mid < to) return;
  box.scrollTo({
    top: box.scrollTop + mid - (from + to) / 2,
    behavior: "instant" as ScrollBehavior,
  });
}

/** The longest a glide to the selection is waited for: past it, the place is said as it is. */
const GLIDE_LIMIT_MS = 900;

/** The window glides to `y`; done when it stopped there (`scrollend`), or after `GLIDE_LIMIT_MS`. */
function glide(y: number): Promise<void> {
  return new Promise((done) => {
    const end = () => {
      clearTimeout(timer);
      removeEventListener("scrollend", end);
      done();
    };
    const timer = setTimeout(end, GLIDE_LIMIT_MS);
    addEventListener("scrollend", end);
    window.scrollTo({ top: y, behavior: "smooth" });
  });
}

export class Viewport {
  private highlight: Highlight | null = null;
  private muteScrollUntil = 0;
  private scrollFrame = 0;
  /** The element focused in the middle of the window, until the person scrolls or presses something in the page. */
  private centred: { el: Element; place?: Rect; room?: number } | null = null;
  /** The last focus asked for: one that came while a glide was under way answers instead of it. */
  private asked: Extract<PortalMessage, { type: "focus" }> | null = null;

  constructor(
    private page: Page,
    private overlay: Overlay,
    private post: (msg: AgentMessage) => void,
  ) {
    addEventListener(
      "scroll",
      () => {
        if (performance.now() < this.muteScrollUntil || this.scrollFrame) return;
        this.scrollFrame = requestAnimationFrame(() => {
          this.scrollFrame = 0;
          this.post({ type: "scroll", seq: this.page.seq, anchor: this.anchor() });
        });
      },
      { passive: true },
    );
    // The window changed under the selected element (the portal's panel folded away): it is in the middle of the new one.
    addEventListener("resize", () => void this.centre(), { passive: true });
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown"] as const)
      addEventListener(type, (e) => e.isTrusted && this.freed(), { capture: true, passive: true });
  }

  /** The person acts in the page: where it is scrolled is theirs. */
  private freed() {
    this.centred = null;
  }

  /**
   * The focused element in the middle of the window — and of whatever box of the page it scrolls in. `smooth` — the page glides
   * there; the promise holds until it stopped (or `GLIDE_LIMIT_MS`), so what is said of the element's place is where it stands. Null —
   * it is there already.
   */
  private centre(smooth = false): Promise<void> | null {
    const { el, place, room } = this.centred ?? {};
    if (!el?.isConnected) return null;
    this.muteScrollUntil = performance.now() + (smooth ? GLIDE_LIMIT_MS : 400);
    // The lens over the window's lower part: the middle of what is left above it.
    const high = Math.min(innerHeight, room ?? innerHeight);
    // What is fixed to the window stays where it is: the page under it is left alone, however many times it is asked.
    if (!pinned(el, ["fixed"])) {
      const r = standing(el, place);
      const y = scrollY + r.y - (high - r.h) / 2;
      const most = document.documentElement.scrollHeight - innerHeight;
      const to = Math.max(0, Math.min(most, y));
      if (smooth && Math.abs(to - scrollY) > 2) return glide(to);
      jump(y);
    }
    // The place of an element this version does not have: no element to scroll into view.
    if (!place && outOfView(el))
      el.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "instant" as ScrollBehavior,
      });
    // The window may not scroll at all (an app fixed to the window, its list a box of its own): the box the element is in
    // brings it to the middle of the room over the lens.
    if (room !== undefined) centreInBox(el, high, place);
    return null;
  }

  /**
   * Where this version is scrolled, by the element at the top of the viewport. A pinned element (a sticky header, a
   * fixed bar) stays at its height whatever the scroll: following it moves nothing, so it is never the anchor.
   */
  private anchor(): ScrollAnchor {
    const max = document.documentElement.scrollHeight - innerHeight;
    const ratio = max > 0 ? scrollY / max : 0;
    if (!this.page.snapshot) return { i: null, offset: 0, ratio };
    for (const y of ANCHOR_YS) {
      if (y >= innerHeight) break;
      const at = document.elementFromPoint(innerWidth / 2, y);
      if (!at || pinned(at)) continue;
      const i = this.page.nodeOf(at);
      const el = i !== undefined ? this.page.refs[i] : undefined;
      if (el && i !== undefined && el !== document.body && el !== document.documentElement) {
        return { i, offset: el.getBoundingClientRect().top, ratio };
      }
    }
    return { i: null, offset: 0, ratio };
  }

  /** Put the anchor element at the same height as on the other version, else the same ratio. */
  follow(m: Extract<PortalMessage, { type: "scrollTo" }>) {
    if (m.seq !== this.page.seq) return;
    const a = m.anchor;
    this.freed();
    this.muteScrollUntil = performance.now() + 200;
    const el = a.i !== null ? this.page.refs[a.i] : undefined;
    jump(
      el?.isConnected
        ? scrollYOf(el, a.offset)
        : a.ratio * (document.documentElement.scrollHeight - innerHeight),
    );
  }

  /** The portal's marks and seams; drawn only for the snapshot they were computed for. */
  setHighlight(m: Highlight) {
    this.highlight = m;
    // The person's switch is not about one capture: it holds while the marks of a new one are on their way.
    this.overlay.setOff(m.off === true);
    this.applyHighlight();
  }

  /** Redraw the highlight on the current capture's elements (call after every capture). */
  applyHighlight() {
    const page = this.page;
    if (!page.snapshot) return;
    const highlight = this.highlight;
    if (!highlight || highlight.seq !== page.seq) {
      this.overlay.set(false, [], []);
      return;
    }
    const refs = page.refs;
    const marks = highlight.marks.flatMap((mark) => {
      const el = refs[mark.i];
      const at = mark.ghost ? refs[mark.ghost.at] : undefined;
      return el ? [{ el, mark, ...(at ? { at } : {}) }] : [];
    });
    const seams = highlight.seams.map((seam) => ({
      after: seam.after !== undefined ? refs[seam.after] : undefined,
      before: seam.before !== undefined ? refs[seam.before] : undefined,
      seam,
    }));
    this.overlay.set(highlight.visible, marks, seams, highlight.note);
  }

  /** Scroll an element into view and spotlight it; say where it ended up. */
  focus(m: Extract<PortalMessage, { type: "focus" }>) {
    this.asked = m;
    const el = this.page.element(m.seq, m.i);
    if (!el) {
      this.post({ type: "focused", seq: this.page.seq, i: m.i, rect: null });
      return;
    }
    const { place, room } = m;
    this.centred =
      m.align === "center"
        ? { el, ...(place ? { place } : {}), ...(room !== undefined ? { room } : {}) }
        : null;
    // A glide under way: what is said waits for it; else it is said at once.
    const moved = this.centred ? this.centre(m.smooth === true) : null;
    if (!this.centred) {
      this.muteScrollUntil = performance.now() + 400;
      jump(scrollYOf(el, 12));
    }
    const d = m.decor;
    this.overlay.setFocus(
      place
        ? null
        : {
            el,
            decor:
              d.kind === "task"
                ? d
                : {
                    kind: "entry",
                    callout: d.callout,
                    ...(d.lines ? { lines: true as const } : {}),
                    spotlight: d.spotlight,
                    ...(d.dim ? { dim: true as const } : {}),
                    decide: d.decide,
                    card: d.card,
                  },
          },
    );
    // The page as the crop will show it: scrolled, and drawn with the marks the portal sent before this focus.
    this.overlay.flush();
    // The lens opened during the selection's glide may ask for the same node with a `place` in it: the late answer of the
    // selection — the node's whole box — stood for that place (2026-12-19).
    if (moved) void moved.then(() => this.asked === m && this.said(m, el));
    else this.said(m, el);
  }

  /** Where the focused element stands now, said to the portal (once the page stopped gliding). */
  private said(m: Extract<PortalMessage, { type: "focus" }>, el: Element) {
    this.post({
      type: "focused",
      seq: this.page.seq,
      i: m.i,
      rect: standing(el, m.place),
      ...(m.text ? { words: textRects(el, m.text) } : {}),
    });
  }

  blur() {
    this.asked = null;
    this.centred = null;
    this.overlay.setFocus(null);
  }
}
