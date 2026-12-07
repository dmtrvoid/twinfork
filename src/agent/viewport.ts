// What the person sees of the page and where it is scrolled: the highlight the portal sends
// (drawn by the Overlay on the Page's elements), the focus that scrolls an element into view,
// and scroll following — this version's scroll is reported as an anchor element both versions
// share, and the other version's anchor is followed. Scrolls we cause ourselves are muted.
import type { AgentMessage, PortalMessage, ScrollAnchor } from "../compare/protocol.js";
import { jump, scrollYOf } from "./dom.js";
import type { Overlay } from "./overlay.js";
import type { Page } from "./page.js";
import { textRects } from "./text-marks.js";

type Highlight = Extract<PortalMessage, { type: "highlight" }>;

/** Heights the scroll anchor is looked for at, top down: below a header bar or two if the page pins them. */
const ANCHOR_YS = [8, 40, 100, 160, 240, 360];

/** The element or an ancestor is fixed or sticky: it does not move with the page's scroll. */
export function pinned(el: Element): boolean {
  for (let p: Element | null = el; p && p !== document.documentElement; p = p.parentElement) {
    const pos = getComputedStyle(p).position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  return false;
}

export class Viewport {
  private highlight: Highlight | null = null;
  private muteScrollUntil = 0;
  private scrollFrame = 0;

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
    const el = this.page.element(m.seq, m.i);
    if (!el) {
      this.post({ type: "focused", seq: this.page.seq, i: m.i, rect: null });
      return;
    }
    this.muteScrollUntil = performance.now() + 400;
    const h = el.getBoundingClientRect().height;
    jump(scrollYOf(el, m.align === "top" ? 12 : (innerHeight - h) / 2));
    const d = m.decor;
    this.overlay.setFocus({
      el,
      decor:
        d.kind === "task"
          ? d
          : {
              kind: "entry",
              callout: d.callout,
              spotlightUntil: d.spotlight ? Date.now() + 1500 : 0,
              decide: d.decide,
              card: d.card,
            },
    });
    // The page as the crop will show it: scrolled, and drawn with the marks the portal sent before this focus.
    this.overlay.flush();
    const r = el.getBoundingClientRect();
    this.post({
      type: "focused",
      seq: this.page.seq,
      i: m.i,
      rect: { x: r.left, y: r.top, w: r.width, h: r.height },
      ...(m.text ? { words: textRects(el, m.text) } : {}),
    });
  }

  blur() {
    this.overlay.setFocus(null);
  }
}
