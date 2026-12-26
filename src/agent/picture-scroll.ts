// The page scrolled for its picture alone. While the lens is open the live page stays put — the lens shows its element — and
// the person looks round the picture of it with the wheel: the boxes under the pointer are scrolled, the page is copied and
// everything is put back within one task, so nothing of it is ever painted. What the page itself holds in place (a bar fixed to
// the window, a header stuck to its box) stands where a real scroll would leave it.
import type { PictureLook } from "../compare/protocol.js";
import { OVERLAY_ID } from "./capture.js";
import { parentOf } from "./dom.js";

const rangeOf = (box: Element) => Math.max(0, box.scrollHeight - box.clientHeight);
const jumpTo = (box: Element, top: number) =>
  box.scrollTo({ top, behavior: "instant" as ScrollBehavior });

/** What the wheel at this point of the window scrolls: the nearest box that has where to go, else the window. */
function boxAt(x: number, y: number): Element | null {
  const root = document.scrollingElement;
  const hit = document.elementsFromPoint(x, y).find((e) => e.id !== OVERLAY_ID) ?? null;
  for (let p = hit; p && p !== root && p !== document.documentElement; p = parentOf(p)) {
    const { overflowY } = getComputedStyle(p);
    if (p !== document.body && /auto|scroll/.test(overflowY) && rangeOf(p) > 0) return p;
  }
  return root;
}

export class PictureScroll {
  /** How far each box is asked to be from where the live page has it; past its ends too — the other version may go further. */
  private wants = new Map<Element, number>();
  private last: Element | null = null;

  /** The page was brought to an element anew: its picture is the page as it stands. */
  reset() {
    this.wants.clear();
    this.last = null;
  }

  /** The person's wheel over the picture, at a point of the window. */
  by(dy: number, x: number, y: number) {
    const box = boxAt(x, y);
    if (!box) return;
    this.last = box;
    this.wants.set(box, (this.wants.get(box) ?? 0) + dy);
  }

  /** `copy` taken with the boxes scrolled; `standsAt` — the element in the lens, measured before and while. */
  during<T>(copy: () => T, standsAt: () => { y: number } | null): { out: T; look: PictureLook } {
    const before = [...this.wants.keys()].map((box) => [box, box.scrollTop] as const);
    const from = standsAt();
    let over = 0;
    let left: PictureLook["left"] = null;
    try {
      for (const [box, top] of before) {
        const want = top + (this.wants.get(box) ?? 0);
        const most = rangeOf(box);
        jumpTo(box, Math.min(most, Math.max(0, want)));
        if (box === this.last) {
          over = want - box.scrollTop;
          left = { up: want, down: most - want };
        }
      }
      const to = standsAt();
      return { out: copy(), look: { moved: from && to ? to.y - from.y : 0, over, left } };
    } finally {
      for (const [box, top] of before.reverse()) jumpTo(box, top);
    }
  }
}
