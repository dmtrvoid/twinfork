// The neighbours an added or removed element moved, for its lens: the item is one, the layout
// around it moved, and the lens says where what stood at its place went (2026-12-19). Only its direct
// neighbours — the siblings of one parent; how a change's whole cascade is shown is open.
import { clip } from "../text/labels.js";
import { SHIFT_NAMES, type ShiftDirection } from "../text/lens-words.js";
import type { Side } from "../types.js";
import { unionOf } from "./group-lens.js";
import type { Rect, SnapNode } from "./protocol.js";

export interface LensShift {
  /** The first of the neighbours that moved (`SHIFT_NAMES`), by name, in the page's order; one with no words is only counted. */
  names: string[];
  /** How many neighbours moved, the nameless ones too. */
  count: number;
  /** The way all of them went, from base to the branch; null — not one way. */
  dir: ShiftDirection | null;
  /** Where the element stands in its area (`area`). */
  where: "first" | "last" | "in";
  /** The area of the page the element is in — not the one it opens itself. */
  area: string;
  /**
   * The neighbour that stands (stood) at the element's place in the version without it, when it moved: its name, which
   * way it went from base to the branch, and its box per version from the element's (or its place's) top left.
   */
  stander: { name: string; dir: ShiftDirection; rect: Record<Side, Rect> } | null;
  /** What the crops show: the element and where the stander stands in either version, from the element's top left. */
  box: Rect;
}

/** A neighbour whose middle moved less than this has not moved, px. */
const MOVED = 4;
/** The crops take in the stander while they grow at most this many times the element across and down. */
const BOX_MAX = 3;
/** The stander covers at least this share of the smaller of the two: the element's place and itself. */
const COVERS = 0.25;
/** A neighbour is named by this many of its letters at most: a paragraph is a neighbour too. */
const NAME_LONG = 24;

const seen = (n: SnapNode): boolean => n.visible && !n.moving && n.rect.w > 0 && n.rect.h > 0;

const nameOf = (n: SnapNode): string => clip((n.text || n.label || "").trim(), NAME_LONG);

/** How much of the smaller of `a` and `b` they share. */
function covers(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
}

/** The middle of a neighbour in its parent: neither the parent's own move nor its scroll is the neighbour's. */
function middleIn(n: SnapNode, parent: SnapNode): { x: number; y: number } {
  const at = n.place ?? { x: n.rect.x - parent.rect.x, y: n.rect.y - parent.rect.y };
  return { x: at.x + n.rect.w / 2, y: at.y + n.rect.h / 2 };
}

const directionOf = (dx: number, dy: number): ShiftDirection =>
  Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";

/** Whether the element `i` is the first or the last thing seen in the area `area`: up to what opens the area, nothing is before or after it. */
function whereIn(nodes: readonly SnapNode[], i: number, area: string): LensShift["where"] {
  let [first, last] = [true, true];
  for (let n = nodes[i]; n; n = nodes[n.parent]) {
    const parent = nodes[n.parent];
    if (!parent || parent.area !== area) break;
    for (const x of nodes) {
      if (x.parent !== parent.i || x.i === n.i || !seen(x)) continue;
      if (x.i < n.i) first = false;
      else last = false;
    }
  }
  return first ? "first" : last ? "last" : "in";
}

/**
 * What the element `i` of the version `from` (the only one that has it) moved. `toOther` — `from`'s nodes to the other
 * version's; `place` — where it would stand there, in that snapshot's coordinates. Null — no neighbour moved.
 */
export function lensShiftOf(
  from: Side,
  i: number,
  nodes: Record<Side, readonly SnapNode[]>,
  toOther: ReadonlyMap<number, number>,
  place: Rect,
): LensShift | null {
  const to: Side = from === "base" ? "branch" : "base";
  const own = nodes[from][i];
  const parent = own && nodes[from][own.parent];
  const there = own && toOther.get(own.parent);
  const parentTo = there === undefined ? undefined : nodes[to][there];
  if (!own || !parent || !parentTo || !seen(own)) return null;

  const moved = nodes[from].flatMap((n) => {
    if (n.parent !== own.parent || n.i === own.i || !seen(n)) return [];
    const j = toOther.get(n.i);
    const t = j === undefined ? undefined : nodes[to][j];
    if (!t || t.parent !== there || !seen(t)) return [];
    const [a, b] = [middleIn(n, parent), middleIn(t, parentTo)];
    const [was, now] = from === "base" ? [a, b] : [b, a];
    const [dx, dy] = [now.x - was.x, now.y - was.y];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < MOVED) return [];
    return [{ n, t, dir: directionOf(dx, dy) }];
  });
  const [one] = moved;
  if (!one) return null;

  const rel = (r: Rect, o: Rect): Rect => ({ x: r.x - o.x, y: r.y - o.y, w: r.w, h: r.h });
  const best = moved
    .map((m) => ({ ...m, share: covers(m.t.rect, place) }))
    .filter((m) => m.share >= COVERS)
    .sort((a, b) => b.share - a.share)[0];
  const stander = best
    ? {
        name: nameOf(best.n),
        dir: best.dir,
        rect: {
          [from]: rel(best.n.rect, own.rect),
          [to]: rel(best.t.rect, place),
        } as Record<Side, Rect>,
      }
    : null;
  const element: Rect = { x: 0, y: 0, w: own.rect.w, h: own.rect.h };
  const wide = (stander && unionOf([element, stander.rect.base, stander.rect.branch])) ?? element;
  const box = wide.w <= element.w * BOX_MAX && wide.h <= element.h * BOX_MAX ? wide : element;
  return {
    names: moved
      .map((m) => nameOf(m.n))
      .filter(Boolean)
      .slice(0, SHIFT_NAMES),
    count: moved.length,
    dir: moved.every((m) => m.dir === one.dir) ? one.dir : null,
    where: whereIn(nodes[from], i, parent.area),
    area: parent.area,
    stander,
    box,
  };
}
