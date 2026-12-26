// Whether something of the page stands over an element: a dialog, a sheet, a sticky bar drawn over what is under it. A
// frame round such an element would ring what covers it — the person looks at a place where nothing of the item is.
import type { Rect } from "../compare/protocol.js";
import { parentOf } from "./dom.js";

/** Less than this shows what is under it: a dimming backdrop covers nothing. */
const OPAQUE = 0.85;

const REPLACED = new Set(["IMG", "VIDEO", "CANVAS", "IFRAME", "EMBED", "OBJECT"]);

/** `rgb(…)`, `rgba(… / a)`, `oklch(… / a)` — how opaque the colour is. */
function alphaOf(colour: string): number {
  if (colour === "transparent") return 0;
  const a = /[,/]\s*([\d.]+)(%?)\s*\)$/.exec(colour.replace(/^rgb\([^,]+,[^,]+,[^,]+\)$/, ""));
  return a ? Number(a[1]) / (a[2] ? 100 : 1) : 1;
}

function opaque(el: Element): boolean {
  const s = getComputedStyle(el);
  if (Number(s.opacity) < OPAQUE) return false;
  if (REPLACED.has(el.tagName)) return true;
  return s.backgroundImage !== "none" || alphaOf(s.backgroundColor) >= OPAQUE;
}

/** The element the pointer would hit at a point, inside open web components too. */
function hitAt(x: number, y: number): Element | null {
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) {
    const inner: Element | null = hit.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  return hit;
}

const chain = (el: Element): Element[] => {
  const out: Element[] = [];
  for (let x: Element | null = el; x; x = parentOf(x)) out.push(x);
  return out;
};

/** At this point something opaque, neither the element's own nor what holds it, is on top. */
function hiddenAt(own: ReadonlySet<Element>, el: Element, x0: number, y0: number): boolean {
  const hit = hitAt(x0, y0);
  if (!hit) return false;
  const over = chain(hit);
  if (over.includes(el)) return false;
  for (const x of over) {
    if (own.has(x)) return false;
    if (paintsAt(x, x0, y0) && opaque(x)) return true;
  }
  return false;
}

/** The box is drawn at the point: a child may stand out of it, and a dialog is hit by a press on its backdrop too. */
function paintsAt(el: Element, x: number, y: number): boolean {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** Every place of the element on screen that was looked at is under something opaque. An element off screen is not covered. */
export function covered(el: Element, r: DOMRect = el.getBoundingClientRect()): boolean {
  if (r.width < 1 || r.height < 1) return false;
  const own = new Set(chain(el));
  const points = [
    [0.5, 0.5],
    [0.15, 0.2],
    [0.85, 0.2],
    [0.15, 0.8],
    [0.85, 0.8],
  ]
    .map(([x = 0, y = 0]) => [r.left + r.width * x, r.top + r.height * y] as const)
    .filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
  return points.length > 0 && points.every(([x, y]) => hiddenAt(own, el, x, y));
}

/** The lines of text asked about in one element: enough to tell a covered one, whatever its size. */
const LINES_MAX = 24;
const NODES_MAX = 400;
/** A line smaller than this either way is for a screen reader, not for the eye. */
const LINE_PX = 4;

/** Where the eye looks at `el` inside `r`, the part of it on screen: along its lines of text, else over its box. */
function eyePoints(el: Element, r: Rect): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const inside = (x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  let lines = 0;
  for (let k = 0, t = walk.nextNode(); t && k < NODES_MAX && lines < LINES_MAX; k++) {
    if (t.textContent?.trim()) {
      range.selectNodeContents(t);
      for (const b of range.getClientRects()) {
        if (b.width < LINE_PX || b.height < LINE_PX) continue;
        const own = [0.1, 0.5, 0.9]
          .map((x) => [b.left + b.width * x, b.top + b.height / 2] as const)
          .filter(([x, y]) => inside(x, y));
        if (own.length) lines++;
        out.push(...own);
      }
    }
    t = walk.nextNode();
  }
  if (out.length) return out;
  return [0.15, 0.5, 0.85].flatMap((x) =>
    [0.2, 0.5, 0.8].map((y) => [r.x + r.w * x, r.y + r.h * y] as const),
  );
}

/** At least half of what the eye looks at in `el` is clear; `r` — the part of it on screen (pointing.ts, `shownRect`). */
export function mostlyClear(el: Element, r: Rect): boolean {
  const own = new Set(chain(el));
  const points = eyePoints(el, r);
  return points.filter(([x, y]) => !hiddenAt(own, el, x, y)).length * 2 >= points.length;
}
