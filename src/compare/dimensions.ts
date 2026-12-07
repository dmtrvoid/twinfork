// The dimensions of a part that changed its size or place (layout by dimension lines): what a drawing would say of it — its width and height «was → now», how far its
// near edge went. The ghost (`ghost.ts`) and the lens's dimension lines (`portal/app/compare/dimension-place.ts`) say it
// alike. Pure.
import { LAYOUT_INNER_MIN_PX } from "../text/rules.js";
import type { Rect } from "./protocol.js";

/**
 * How far a box went along an axis: by its near edge; nothing when it only grew or shrank with one edge kept (the hero's
 * button grew left of its kept right edge: «↔ 52 → 162 px», not «← 110 px»).
 */
export function went(near0: number, side0: number, near1: number, side1: number): number {
  const d = near1 - near0;
  const far = near1 + side1 - (near0 + side0);
  const sized = Math.abs(side1 - side0) >= LAYOUT_INNER_MIN_PX;
  return sized && (Math.abs(d) < LAYOUT_INNER_MIN_PX || Math.abs(far) < LAYOUT_INNER_MIN_PX)
    ? 0
    : d;
}

/**
 * One dimension of a part, written as a changed dimension of a drawing (GOST 2.503, 5.9: the old number crossed out, the new one next to it):
 * `w` / `h` — its side; `x` / `y` — its near edge from the origin the dimension is measured from (the element's edge, as a
 * drawing places a part from its base). `was` — base's number, `now` — the branch's, rounded px.
 */
export interface Dimension {
  of: "w" | "h" | "x" | "y";
  was: number;
  now: number;
}

const big = (n: number) => Math.abs(n) >= LAYOUT_INNER_MIN_PX;

/**
 * The dimensions of a part that stood at `was` and stands at `now`, both from the same corner of its element; `origin` —
 * where its place is measured from, in the same px (the element's own corner by default). A place is said only when the
 * part went (`went`), not when it grew with one edge kept.
 */
export function dimensionsOf(was: Rect, now: Rect, origin = { x: 0, y: 0 }): Dimension[] {
  const out: Dimension[] = [];
  const r = Math.round;
  if (big(now.w - was.w)) out.push({ of: "w", was: r(was.w), now: r(now.w) });
  if (big(went(was.x, was.w, now.x, now.w)))
    out.push({ of: "x", was: r(was.x - origin.x), now: r(now.x - origin.x) });
  if (big(now.h - was.h)) out.push({ of: "h", was: r(was.h), now: r(now.h) });
  if (big(went(was.y, was.h, now.y, now.h)))
    out.push({ of: "y", was: r(was.y - origin.y), now: r(now.y - origin.y) });
  return out;
}
