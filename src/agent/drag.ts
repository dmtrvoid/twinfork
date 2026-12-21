// A drag of the person's made again here, the way the pointer makes one: a press, its moves along the way the person's
// went, the release. The browser does around a real pointer what a dispatched event does not, and it is done here for the
// time of the drag: the events go to the element that captured the pointer (a page's `setPointerCapture` of a dispatched
// pointer throws), the elements the pointer crosses hear it come and leave, the click follows the release. One pointer:
// while it drags, the next step and the repeated hover wait for it (`dragging`).
import type { Point } from "../compare/anchor.js";
import { nodeUnder, pointerMove, pointIn, pressFocus } from "./dom.js";
import { captures, POINTER_ID } from "./pointer-capture.js";

/** How many moves a drag without a known way makes between its press and its release, a frame apart. */
const STRAIGHT_MOVES = 10;

let running: Promise<void> | null = null;

/** The drag being made here, till its end; null — none. */
export const dragging = (): Promise<void> | null => running;

/** `way` — the pointer's moves from the press on, px from it, the last one the release; absent — a straight line. */
export interface Drag {
  from: Element;
  at: Point | undefined;
  to: Element;
  toAt: Point | undefined;
  way: readonly Point[] | undefined;
}

export function dragAlong(drag: Drag): Promise<void> {
  const mine = make(drag).finally(() => {
    if (running === mine) running = null;
  });
  running = mine;
  return mine;
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

/**
 * The points of the drag here, its release last. The way keeps its shape from the press; where the release stands
 * elsewhere from the press than in the version it was made in (another layout), the difference is spread along it.
 */
export function pointsOf(a: Point, b: Point, way: readonly Point[] | undefined): Point[] {
  const end = way?.at(-1);
  if (!way || !end)
    return Array.from({ length: STRAIGHT_MOVES }, (_, k) => ({
      x: a.x + ((b.x - a.x) * (k + 1)) / STRAIGHT_MOVES,
      y: a.y + ((b.y - a.y) * (k + 1)) / STRAIGHT_MOVES,
    }));
  const off = { x: b.x - a.x - end.x, y: b.y - a.y - end.y };
  let gone = 0;
  let last: Point = { x: 0, y: 0 };
  const lengths = way.map((p) => {
    gone += Math.hypot(p.x - last.x, p.y - last.y);
    last = p;
    return gone;
  });
  return way.map((p, k) => {
    const share = gone ? (lengths[k] ?? gone) / gone : 1;
    return { x: a.x + p.x + off.x * share, y: a.y + p.y + off.y * share };
  });
}

/** The nearest element that has both: what the browser clicks after a press on one and a release on the other. */
function commonOf(a: Element, b: Element): Element | null {
  for (let x: Element | null = a; x; x = x.parentElement) if (x.contains(b)) return x;
  return null;
}

async function make({ from, at, to, toAt, way }: Drag) {
  const a = pointIn(from, at);
  const points = pointsOf(a, pointIn(to, toAt), way);
  const start = nodeUnder(from, a);
  const held = captures();
  const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
  const under = (p: Point, fallback: Element) =>
    held.element() ?? document.elementFromPoint(p.x, p.y) ?? fallback;
  const fire = (el: Element, kind: "down" | "up", p: Point) => {
    const o = { ...base, clientX: p.x, clientY: p.y, buttons: kind === "up" ? 0 : 1 };
    el.dispatchEvent(
      new PointerEvent(`pointer${kind}`, {
        ...o,
        pointerId: POINTER_ID,
        isPrimary: true,
        pointerType: "mouse",
      }),
    );
    const m = new MouseEvent(`mouse${kind}`, { ...o, detail: 1 });
    el.dispatchEvent(m);
    return m;
  };
  try {
    const down = fire(start, "down", a);
    pressFocus(from, start, down.defaultPrevented);
    let over = start;
    for (const p of points) {
      // The page has its moment between two moves, as between a person's: what it draws, what it keeps of the last one.
      await frame();
      const next = under(p, start);
      pointerMove(over, next, p, 1);
      over = next;
    }
    await frame();
    const end = points.at(-1) ?? a;
    const target = under(end, to);
    fire(target, "up", end);
    const clicked = start.isConnected ? commonOf(held.element() ?? start, target) : null;
    held.release();
    clicked?.dispatchEvent(
      new MouseEvent("click", { ...base, clientX: end.x, clientY: end.y, detail: 1 }),
    );
  } finally {
    held.restore();
  }
}
