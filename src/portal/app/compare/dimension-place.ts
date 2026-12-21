// Where a crop of the lens draws the dimension lines of its changes of size and place (drawn by the rules of drafting):
// extension lines from the edges, a dimension line with arrows, the number over it near its middle, never framed (GOST
// 2.307, 5.24, 5.31); a vertical one turned, left of its line (5.27); no room between the arrows — arrows outside and the
// number on the shelf of a leader (5.21, 5.30); a second dimension further off (5.26). Each crop is the drawing of its own
// version: base's crop writes base's numbers,
// the branch's the branch's; the change's number in a circle with a thin line to it (GOST 2.503, 5.11). A width over the part (else under it); its place — from the element's edge to the part's (as a drawing
// places a part from its base), under it (else over it); a height and a place by y beside it. A part whose lines do not fit
// in the crop or touch another part, number or line keeps only its number; a picked row draws its lines alone. Pure: boxes in
// the crop's screen px in, segments and boxes out.
import type { Dimension } from "../../../compare/dimensions.js";
import type { Box } from "./geometry";

/** A number over a line: its height, and (an estimate for 12 px tabular digits) the width of a character. */
const LABEL_H = 14;
const CH = 6.8;
/** Air between a number and its line, and round a circle. */
const AIR = 2;
/** How far a dimension line stands from the edge when its number is on the far side of it — and when it lies between. */
const NEAR = 6;
const PAST = LABEL_H + AIR * 2 + 2;
/** How far an extension line runs past its dimension line. */
const OVER = 3;
/** Arrows outside a short line point in: the line runs this far past each edge. */
const TAIL = 10;
/** How far a second dimension stands from the first. */
const TIER = LABEL_H + AIR * 2;
/** The change's number in its circle (GOST 2.503, 5.11): its size, and how far it stands off the number it marks. */
const MARK = 18;
const MARK_OFF = 6;
/** Screen px a crop keeps over and under its element when it draws dimension lines (`geometry.ts`, `room`). */
export const DIM_ROOM = PAST + LABEL_H;

/**
 * A change's ring lies on its border (the extension lines go on from its
 * sides), drawn out of it by at most its thickness (`Crop`: `ring-1`, the picked one `ring-2`): what nothing may touch.
 */
const RING = 2;
export const ringBox = (b: Box): Box => ({
  x: b.x - RING,
  y: b.y - RING,
  w: b.w + RING * 2,
  h: b.h + RING * 2,
});
/** The number on a change's corner (`Crop`): a 16 px circle centred on its top right corner. */
const BADGE = 16;
export const cornerBadge = (b: Box): Box => ({
  x: b.x + b.w - BADGE / 2,
  y: b.y - BADGE / 2,
  w: BADGE,
  h: BADGE,
});

/**
 * A change of a crop that has dimensions: its row's number, where it stands in this crop, and what its place is measured
 * from — the element's box (its corner the origin, its edge where the origin's extension line starts) or, for the element
 * itself, the holder's corner as a point (the line then starts at the element's own edge). Number 0 — the crop's element
 * itself (an item that is itself resized or shifted): no row, no number.
 */
export interface DimKid {
  n: number;
  /** Its row is the picked one. */
  on: boolean;
  now: Box;
  origin: Box;
  dims: readonly Dimension[];
}

export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DrawnDim {
  /** The number of the change it is of. */
  n: number;
  of: Dimension["of"];
  was: number;
  now: number;
  /** The number this crop's version has — base's in base's crop, the branch's in the branch's. */
  value: number;
  line: Seg;
  /** The two arrowheads: each tip at an edge and the way it points (out on a long line, in from outside on a short one). */
  arrows: Array<{ x: number; y: number; dx: number; dy: number }>;
  ext: Seg[];
  /** The number's box: over the line (turned for a vertical one), or over the shelf of a leader. */
  label: Box;
  /** Turned to be read from below (a vertical dimension). */
  turned: boolean;
  /** No room between the arrows: the leader from the line and the shelf the number stands on. */
  shelf: Seg[];
}

export interface DimPlan {
  dims: DrawnDim[];
  /** Where the number of a change that has lines goes (its circle), and the thin line from it to its first number. */
  marks: Map<number, { box: Box; leader: Seg }>;
}

/** The width of a number. */
const labelW = (value: number) => Math.ceil(`${value}`.length * CH + 4);

export const hit = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inCrop = (a: Box, crop: { w: number; h: number }) =>
  a.x >= 0 && a.y >= 0 && a.x + a.w <= crop.w && a.y + a.h <= crop.h;
const boxOf = ({ x1, y1, x2, y2 }: Seg): Box => ({
  x: Math.min(x1, x2) - 0.5,
  y: Math.min(y1, y2) - 0.5,
  w: Math.abs(x2 - x1) + 1,
  h: Math.abs(y2 - y1) + 1,
});

interface Option {
  dim: DrawnDim;
  /** What it covers: its number, its line, its shelf. */
  boxes: Box[];
}

/** The ways a dimension can be drawn, best first. */
function options(kid: DimKid, d: Dimension, value: number): Option[] {
  const { now, origin } = kid;
  const out: Option[] = [];
  const lw = labelW(value);
  // The origin is a box (the element): its extension line starts at its edge; a point (the holder): at the part's.
  const framed = origin.w > 0 || origin.h > 0;
  const horizontal = d.of === "w" || d.of === "x";
  const [ax, ay] = horizontal ? [1, 0] : [0, 1];
  /** One way to draw it: arrows at `a`…`b` along the axis, out (`inside`) or in from outside. */
  const make = (
    line: Seg,
    [a, b]: [number, number],
    inside: boolean,
    ext: Seg[],
    label: Box,
    shelf: Seg[] = [],
  ) => {
    const s = inside ? -1 : 1;
    const tip = (v: number, k: number) =>
      horizontal
        ? { x: v, y: line.y1, dx: k * s * ax, dy: 0 }
        : { x: line.x1, y: v, dx: 0, dy: k * s * ay };
    out.push({
      dim: {
        n: kid.n,
        of: d.of,
        was: d.was,
        now: d.now,
        value,
        line,
        arrows: [tip(a, 1), tip(b, -1)],
        ext,
        label,
        turned: !horizontal,
        shelf,
      },
      boxes: [label, boxOf(line), ...shelf.map(boxOf)],
    });
  };
  if (horizontal) {
    const [x1, x2] =
      d.of === "w"
        ? [now.x, now.x + now.w]
        : [Math.min(origin.x, now.x), Math.max(origin.x, now.x)];
    const [a, b] = d.of === "w" ? (["above", "below"] as const) : (["below", "above"] as const);
    for (const [side, tier] of [
      [a, 0],
      [b, 0],
      [a, 1],
      [b, 1],
    ] as const) {
      const up = side === "above";
      // The number stands over its line: under the part the line goes further off, the number between them.
      const edge = up ? now.y : now.y + now.h;
      const y = up ? edge - NEAR - tier * TIER : edge + PAST + tier * TIER;
      const from = framed ? (up ? origin.y : origin.y + origin.h) : edge;
      const ext = (d.of === "w" ? [x1, x2] : [origin.x, now.x]).map((x, i) => ({
        x1: x,
        y1: d.of === "x" && i === 0 ? from : edge,
        x2: x,
        y2: y + (up ? -OVER : OVER),
      }));
      const ly = y - AIR - LABEL_H;
      if (x2 - x1 >= lw + 8) {
        const label = { x: (x1 + x2 - lw) / 2, y: ly, w: lw, h: LABEL_H };
        make({ x1, y1: y, x2, y2: y }, [x1, x2], true, ext, label);
        continue;
      }
      // No room between the arrows: they point in from outside, and the number stands over the line carried on past an
      // arrow (GOST 2.307, 5.30) — or on a shelf off the line's middle.
      for (const right of [true, false]) {
        const lx = right ? x2 + TAIL + AIR : x1 - TAIL - AIR - lw;
        const line = right
          ? { x1: x1 - TAIL, y1: y, x2: lx + lw, y2: y }
          : { x1: lx, y1: y, x2: x2 + TAIL, y2: y };
        make(line, [x1, x2], false, ext, { x: lx, y: ly, w: lw, h: LABEL_H });
      }
      const mx = (x1 + x2) / 2;
      const sy = up ? y - LABEL_H : y + LABEL_H;
      for (const right of [true, false]) {
        const sx = right ? x2 + TAIL + NEAR : x1 - TAIL - NEAR - lw;
        const shelf = [
          { x1: mx, y1: y, x2: right ? sx : sx + lw, y2: sy },
          { x1: sx, y1: sy, x2: sx + lw, y2: sy },
        ];
        const line = { x1: x1 - TAIL, y1: y, x2: x2 + TAIL, y2: y };
        make(
          line,
          [x1, x2],
          false,
          ext,
          { x: sx, y: sy - AIR - LABEL_H, w: lw, h: LABEL_H },
          shelf,
        );
      }
    }
    return out;
  }
  const [y1, y2] =
    d.of === "h" ? [now.y, now.y + now.h] : [Math.min(origin.y, now.y), Math.max(origin.y, now.y)];
  for (const right of [true, false]) {
    // The number is turned and stands left of its line: right of the part the line goes further off, the number between.
    const edge = right ? now.x + now.w : now.x;
    const x = right ? edge + PAST : edge - NEAR;
    const from = framed ? (right ? origin.x + origin.w : origin.x) : edge;
    const ext = (d.of === "h" ? [y1, y2] : [origin.y, now.y]).map((y, i) => ({
      x1: d.of === "y" && i === 0 ? from : edge,
      y1: y,
      x2: x + (right ? OVER : -OVER),
      y2: y,
    }));
    const inside = y2 - y1 >= lw + 8;
    const line = inside ? { x1: x, y1, x2: x, y2 } : { x1: x, y1: y1 - TAIL, x2: x, y2: y2 + TAIL };
    const label = { x: x - AIR - LABEL_H, y: (y1 + y2 - lw) / 2, w: LABEL_H, h: lw };
    make(line, [y1, y2], inside, ext, label);
  }
  return out;
}

/**
 * Where a change's circle can stand off its number, best first — beside it level with its foot, or up off its corner —
 * and the thin line from it to the number.
 */
function marksFor(label: Box): Array<{ box: Box; leader: Seg }> {
  const right = { x: label.x + label.w + MARK_OFF, end: label.x + label.w };
  const left = { x: label.x - MARK_OFF - MARK, end: label.x };
  return [label.y + label.h - MARK, label.y - MARK].flatMap((y) =>
    [right, left].map(({ x, end }) => ({
      box: { x, y, w: MARK, h: MARK },
      leader: { x1: x + MARK / 2, y1: y + MARK / 2, x2: end, y2: label.y + label.h / 2 },
    })),
  );
}

/**
 * The dimension lines of a crop's changes, in their numbers' order. `kids` — the changes with dimensions; `marks` — what
 * else the crop draws that no line, number or circle may touch: every change's ring and the numbers on the changes'
 * corners. A picked change (`on`) draws alone and only minds the crop's edges and its own box.
 */
export function placeDimensions(
  kids: readonly DimKid[],
  crop: { w: number; h: number },
  marks: { boxes: readonly Box[]; badges: ReadonlyMap<number, Box> },
  /** Which version's numbers this crop writes: each crop draws its own version. */
  version: "was" | "now" = "now",
): DimPlan {
  const picked = kids.some((k) => k.on);
  const plan: DimPlan = { dims: [], marks: new Map() };
  const taken: Box[] = [];
  for (const kid of kids) {
    if (picked && !kid.on) continue;
    // A picked change minds only its own box; else every change, every other number and what is already drawn.
    const others = picked
      ? [kid.now]
      : [
          ...marks.boxes,
          ...[...marks.badges].flatMap(([n, b]) => (n === kid.n ? [] : [b])),
          ...taken,
        ];
    const mine: Box[] = [];
    const clear = (b: Box) =>
      inCrop(b, crop) && !others.some((x) => hit(b, x)) && !mine.some((x) => hit(b, x));
    const drawn: DrawnDim[] = [];
    let mark: { box: Box; leader: Seg } | undefined;
    for (const d of kid.dims) {
      let fit: Option | undefined;
      for (const o of options(kid, d, d[version])) {
        if (!o.boxes.every(clear)) continue;
        // The first number of a numbered change carries its circle: it must fit too.
        if (kid.n > 0 && !mark) {
          const m = marksFor(o.dim.label).find(
            (c) => clear(c.box) && !o.boxes.some((b) => hit(b, c.box)),
          );
          if (!m) continue;
          mark = m;
          mine.push(m.box);
        }
        fit = o;
        break;
      }
      if (!fit) {
        drawn.length = 0;
        mark = undefined;
        break;
      }
      mine.push(...fit.boxes);
      drawn.push(fit.dim);
    }
    if (!drawn.length) continue;
    plan.dims.push(...drawn);
    if (mark) plan.marks.set(kid.n, mark);
    taken.push(...mine);
  }
  return plan;
}
