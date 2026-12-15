// Whether something of the page stands over an element: a dialog, a sheet, a sticky bar drawn over what is under it. A
// frame round such an element would ring what covers it — the person looks at a place where nothing of the item is.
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
function hiddenAt(own: ReadonlySet<Element>, el: Element, x: number, y: number): boolean {
  const hit = hitAt(x, y);
  if (!hit) return false;
  const over = chain(hit);
  if (over.includes(el)) return false;
  for (const x of over) {
    if (own.has(x)) return false;
    if (opaque(x)) return true;
  }
  return false;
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
