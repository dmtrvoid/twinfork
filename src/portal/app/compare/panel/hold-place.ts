// The list holds the place under the person's pointer. Items of the review come after the panel is drawn (the start page
// moves on its own, a snapshot of the branch brings more); inserted above a row the pointer rests on they push it down, and
// the next click lands on what the person never aimed at (a click on one file's row opened another file).
// While the pointer is over the list, a change of the content that moves the row under it is undone by the scroll — the row
// stays under the pointer — and `above` says the list has something new over the top (a line there, ItemList.tsx), so
// what came is not lost, only not thrown under the pointer. The person's own step (a click, a key) moves rows as it will: a
// moment after it the list does not hold the place.
import { useCallback, useEffect, useState } from "react";

/** How long after the person's own click or key the list lets the rows move (their card opens, the one before it closes). */
export const OWN_STEP_MS = 700;

/** What the pointer is on: the element itself, not its row — a row that holds many lines moves as a whole only when the lines above it do. */
function rowAt(list: HTMLElement, x: number, y: number): HTMLElement | null {
  const hit = document.elementFromPoint(x, y);
  return hit instanceof HTMLElement && list.contains(hit) ? hit : null;
}

/**
 * `bind` — the ref of the list's element (the round tab's list is another element than the main one); `above` — something
 * came over the top while the place was held; `top()` goes there and clears it.
 */
export function useHoldPlace() {
  const [above, setAbove] = useState(false);
  const [el, bind] = useState<HTMLElement | null>(null);
  const top = useCallback(() => {
    el?.scrollTo({ top: 0 });
    setAbove(false);
  }, [el]);
  useEffect(() => {
    if (!el) return;
    const at = { x: 0, y: 0, in: false };
    let row: HTMLElement | null = null;
    let was = 0;
    let own = Number.NEGATIVE_INFINITY;
    const take = () => {
      row = at.in ? rowAt(el, at.x, at.y) : null;
      was = row?.getBoundingClientRect().top ?? 0;
    };
    const onMove = (e: PointerEvent) => {
      at.x = e.clientX;
      at.y = e.clientY;
      at.in = true;
      take();
    };
    const onLeave = () => {
      at.in = false;
      row = null;
    };
    const onOwn = () => {
      own = performance.now();
    };
    // The scroll this hook made is no reason to pick another row: only the person's own (wheel, bar) re-aims it.
    let mine = Number.NaN;
    const onScroll = () => {
      if (el.scrollTop !== mine) take();
      if (el.scrollTop <= 1) setAbove(false);
    };
    // Every frame the pointer is over the list, before the paint: whatever moved the row — a node, a class, a late image —
    // is undone in the same frame, so no frame is drawn with the row elsewhere.
    let frame = 0;
    const hold = () => {
      frame = requestAnimationFrame(hold);
      if (!at.in) return;
      if (!row?.isConnected) return take();
      const now = row.getBoundingClientRect().top;
      const moved = now - was;
      if (Math.abs(moved) < 1 || performance.now() - own < OWN_STEP_MS) {
        was = now;
        return;
      }
      el.scrollTop += moved;
      mine = el.scrollTop;
      if (moved > 0) setAbove(true);
      was = row.getBoundingClientRect().top;
    };
    frame = requestAnimationFrame(hold);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("scroll", onScroll);
    el.addEventListener("pointerdown", onOwn, true);
    document.addEventListener("keydown", onOwn, true);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointerdown", onOwn, true);
      document.removeEventListener("keydown", onOwn, true);
    };
  }, [el]);
  return { above, top, bind };
}
