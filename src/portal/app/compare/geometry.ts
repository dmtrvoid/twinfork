// The stage's geometry, shared by the stage (which lays the iframes out) and the toolbar
// (whose scale menu shows the width the site sees at each scale). The stage's size is
// kept in a module-level store — there is one stage per screen — rather than in the compare
// state: it is a measurement, not something the session decides, and the fixtures and the
// scenario harness build compare states without a stage.
import { useSyncExternalStore } from "react";
import type { Rect } from "../../../compare/protocol.js";
import { LENS_MIN_BAND, LENS_PAD } from "../../../text/rules.js";
import { SIDES, type Side } from "../../../types.js";
import { createStore } from "../store";
import type { Scale } from "./model";

/**
 * Above the iframes the stage moves (z 60): the lens's curtain, its marks, the dim of the page; and the band
 * of a group's frames over the canvas's iframes, which stay where the view puts them.
 */
export const OVER_FRAMES = 61;

/** The gap between the stage's edge and the halves, and between the halves, in split view. */
export const GAP = 6;
/** The version's label above each half in split view: a row of its own, never over the site. */
export const LABEL = 22;

export interface StageSize {
  w: number;
  h: number;
}

const stage = createStore<StageSize>({ w: 0, h: 0 });

/** The stage reports its size whenever it changes. */
export const setStageSize = (size: StageSize) => stage.set(size);

export const useStageSize = (): StageSize => useSyncExternalStore(stage.subscribe, stage.get);

/** «Side by side» across the canvas (base left of the branch) or stacked (base above the branch): split-axis.ts. */
export type SplitAxis = "side" | "stacked";

/** Where a version's cell stands in the stage in split view (its label above it), from the stage's top-left. */
export interface Cell {
  left: number;
  top: number;
}

/**
 * Split view geometry: each version at `k` of a virtual size, in its cell of the stage — side by side, or stacked.
 * «Fit» is the canvas's width in a cell: the site lays itself out as it would in the canvas alone.
 */
export function splitLayout(size: StageSize, scale: Scale, axis: SplitAxis = "side") {
  const side = axis === "side";
  const cellW = Math.max(1, side ? (size.w - GAP * 3) / 2 : size.w - GAP * 2);
  const cellH = Math.max(1, side ? size.h - GAP * 2 - LABEL : (size.h - GAP * 3 - LABEL * 2) / 2);
  const k = scale === "fit" ? cellW / size.w : scale;
  const cells: [Cell, Cell] = side
    ? [
        { left: GAP, top: GAP + LABEL },
        { left: GAP * 2 + cellW, top: GAP + LABEL },
      ]
    : [
        { left: GAP, top: GAP + LABEL },
        { left: GAP, top: GAP * 2 + LABEL * 2 + cellH },
      ];
  return { cellW, k, width: cellW / k, height: cellH / k, cells };
}

/**
 * The size each version's iframe has: the canvas in Overlay, the zoom's virtual size in Side by side. The lens keeps
 * it (the page never lays itself out anew under the crop); its change is what makes the agents measure the lens's
 * element again (stage.tsx) — a zoom of Overlay does not change it.
 */
export function frameSize(
  size: StageSize,
  view: { mode: "overlay" | "split"; scale: Scale },
  axis: SplitAxis = "side",
) {
  if (view.mode !== "split") return size;
  const geo = splitLayout(size, view.scale, axis);
  return { w: geo.width, h: geo.height };
}

// ---- the lens ----
// The band opens right under the element and is cut like the canvas side by side: the base crop under the base
// half, the branch crop under the branch half — in Overlay too; stacked (split-axis.ts) — the base crop over the
// branch's, each across the canvas. The crops are the versions' own iframes, moved and scaled over the band's slots
// (stage.tsx): live, never screenshots.

/**
 * The crops' zoom: 100 / 130 / 160 % of the crop's own fit (`lensScale`) — not the site's own size: a small
 * element is first brought up to its slot, at most `LENS_FIT_MAX` times.
 */
export type LensZoom = 1 | 1.3 | 1.6;
export const LENS_ZOOMS: readonly LensZoom[] = [1, 1.3, 1.6];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Rects = Record<"base" | "branch", Rect | null>;

/**
 * An element the page does not draw — `display: none` at this width, hidden by a container query — has a box of no area:
 * there is nothing of it to crop. The lens treats it as an element with no rect, but says «not shown», not «not in this version».
 */
export const isUndrawn = (r: Rect | null): boolean => !!r && (r.w <= 0 || r.h <= 0);

/** `rects` with the undrawn ones as none, and which sides they were. */
export function drawnRects(rects: Rects): {
  rects: Rects;
  undrawn: Record<"base" | "branch", boolean>;
} {
  const undrawn = { base: isUndrawn(rects.base), branch: isUndrawn(rects.branch) };
  if (!undrawn.base && !undrawn.branch) return { rects, undrawn };
  return {
    rects: {
      base: undrawn.base ? null : rects.base,
      branch: undrawn.branch ? null : rects.branch,
    },
    undrawn,
  };
}

/**
 * The crops' columns, from the canvas's left edge: side by side — the halves of `splitLayout`; stacked — each across
 * the canvas, as its cells. The lens's in Overlay too.
 */
export function lensColumns(
  size: StageSize,
  axis: SplitAxis = "side",
): { left: number; width: number }[] {
  const { cellW, cells } = splitLayout(size, "fit", axis);
  return cells.map((c) => ({ left: c.left, width: cellW }));
}

/**
 * Where the band starts, from the canvas's top: right under the element as the canvas draws it now (side by side — the
 * lower of the two halves' elements; stacked — the upper cell's, `stackedLead`: the band's crops are the two cells
 * then; Overlay — the version on top), and never so low that the band would be
 * shorter than `LENS_MIN_BAND` — it ends at the foot of the canvas. No rect yet — the top of the canvas.
 *
 * Given the band's own measure (`frame`), also never so low that the page above the element leaves a void over the
 * band: `lensFillTop`.
 *
 * Never above the room's top (`lensRoomTop`): side by side the halves' labels keep their row over the band.
 *
 * `view.axis` is how the split cuts the canvas (split-axis.ts), the lens's cut in Overlay too; none — side by side.
 */
export function lensBandTop(
  size: StageSize,
  view: LensCut,
  rects: Rects,
  frame?: LensBandFrame,
): number {
  const under = bandUnder(size, view, rects);
  const top = frame ? Math.min(under, lensFillTop(view, rects, frame)) : under;
  return Math.max(lensRoomTop(view), top);
}

/** What the band's place needs of the canvas's view: its mode, zoom and top version, and the split's cut. */
export interface LensCut {
  mode: "overlay" | "split";
  scale: Scale;
  top: "base" | "branch";
  axis?: SplitAxis;
}

/**
 * Where the room over the band starts on the canvas: its top; in split view under the row of the labels («Before ·
 * base» / «After · branch», drawn only there — the stage's frames start under it too; stacked, the upper cell's label,
 * the same row: `splitLayout`'s first cell).
 */
export const lensRoomTop = (view: { mode: "overlay" | "split" }): number =>
  view.mode === "split" ? GAP + LABEL : 0;

/**
 * The versions whose page shows over the band, dimmed: both side by side (each over its own half); stacked — only the
 * upper crop's (`stackedLead`): both are across the canvas, the other's would draw over it.
 */
export const overBand = (rects: Rects, axis: SplitAxis = "side"): ("base" | "branch")[] =>
  axis === "stacked" ? [stackedLead(rects)] : ["base", "branch"];

/** What the «fill» ceiling needs of the band: its crops' width and zoom, and its head — from its top to its slots'. */
export interface LensBandFrame extends CropScale {
  width: number;
  zoom: LensZoom;
  head: number;
}

/**
 * The lowest band top at which each version's page above its element still fills the room over the band. Over the
 * band the version's iframe is the one moved into its crop (`lensPlace`: at the crop's scale, the element in its slot
 * `head` under the band's top) and shows only its viewport; its top must not come below where the room starts — the
 * canvas's top, in split view under the labels (stage: `above.from`). The versions shown over the band (`overBand`):
 * side by side both halves, in Overlay too; stacked only the upper crop's, at its own crop's height. No rect — no
 * ceiling.
 */
export function lensFillTop(
  view: { mode: "overlay" | "split"; axis?: SplitAxis },
  rects: Rects,
  frame: LensBandFrame,
): number {
  const from = lensRoomTop(view);
  const shown = overBand(rects, view.axis)
    .map((side) => rects[side])
    .filter((r): r is Rect => !!r);
  const crop = lensCropHeight(shown, frame, Number.POSITIVE_INFINITY, 0);
  let top = Number.POSITIVE_INFINITY;
  for (const r of shown) {
    const k = lensScale({ ...frame, slot: { x: 0, y: 0, w: frame.width, h: 0 } }, r);
    const offY = Math.max(0, (crop - cropH(r, k, frame.room)) / 2);
    top = Math.min(top, from + r.y * k - roomAbove(k, frame.room) - offY - frame.head);
  }
  return top;
}

function bandUnder(size: StageSize, view: LensCut, rects: Rects): number {
  let bottom = 0;
  if (view.mode === "split") {
    const { k, cells } = splitLayout(size, view.scale, view.axis);
    const top = cells[0].top;
    if (view.axis === "stacked") {
      const r = rects[stackedLead(rects)];
      if (r) bottom = top + (r.y + r.h) * k;
    } else
      for (const r of [rects.base, rects.branch])
        if (r) bottom = Math.max(bottom, top + (r.y + r.h) * k);
  } else {
    const r = rects[view.top] ?? rects[view.top === "base" ? "branch" : "base"];
    if (r) bottom = r.y + r.h;
  }
  const lowest = size.h - Math.min(size.h, LENS_MIN_BAND);
  return Math.max(0, Math.min(bottom ? bottom + GAP : 0, lowest));
}

/**
 * Stacked, the version the band stands under (in the upper cell) and whose page shows above it, dimmed: base, or the
 * branch where base has no element. The other's page above would draw over it.
 */
export const stackedLead = (rects: Rects): "base" | "branch" =>
  rects.base || !rects.branch ? "base" : "branch";

/**
 * How a crop draws its element: its zoom, 1 / 1.3 / 1.6 (`lensScale`), the line it keeps over and under the element for the
 * dimension lines of its changes, and the span its fit is taken
 * from (`lensSpan`). One set: every place that sizes or places a crop takes all three, so the stage, the crops and the band
 * never disagree on the crop's height.
 */
export interface CropScale {
  zoom: number;
  room: number;
  /**
   * The wider of the two versions' elements, site px (`lensSpan`): both crops take their fit from it, so the same text is
   * the same size in base and in the branch. 0 — each crop by its own element.
   */
  span: number;
  /**
   * Screen px the crop keeps on its left and right of the element: an element whose own height or
   * top changed draws that line beside it — a banner across the crop had no room there, and the line was dropped whole.
   * 0 or none — the element across the slot, as before.
   */
  side?: number;
}

/** What the stage needs of a slot to put a version's iframe over it (screen coordinates). */
export interface LensTarget extends CropScale {
  /** The slot the element goes into. */
  slot: Box;
  /** The page above the element shows here too, dimmed (the band's side view): the screen y range. */
  above?: { from: number; to: number };
  /** How far the element is scrolled in its slot (it is taller than the slot), in slot pixels; clamped by `lensPlace`. */
  scroll?: number;
  /** How far the element is scrolled across its slot (wider than the slot at 130 / 160 %), slot pixels; clamped by `lensPlace`. */
  scrollX?: number;
  /** The swipe: only this screen x range of the slot shows the version. */
  clipX?: { from: number; to: number };
}

export interface LensPlace {
  left: number;
  top: number;
  k: number;
  /** A `clip-path` in the iframe's own (unscaled) pixels. */
  clip: string;
}

/**
 * How much larger than the site a crop may draw an element at 100 % («by the slot, up to
 * ×2» — a small element, a caption under a list, comes up to readable without changing the canvas's scale).
 */
export const LENS_FIT_MAX = 2;

/**
 * The crop's scale for an element in a slot: at 100 % the element (the wider of the two versions', `span`) across the
 * slot, at most `LENS_FIT_MAX` times the site's own pixels — a wide one is shrunk to the slot as before; 130 / 160 %
 * magnify that.
 */
const lensScale = (t: Pick<LensTarget, "zoom" | "slot" | "span" | "side">, r: Rect): number =>
  Math.min(
    LENS_FIT_MAX,
    Math.max(0, t.slot.w - 2 * (t.side ?? 0)) / (Math.max(t.span, r.w) + LENS_PAD * 2),
  ) * t.zoom;

/**
 * `CropScale.span` of the two versions' elements: the wider one's width; none measured — 0. An item that is itself resized or
 * shifted (`self`, `CompareState.lensSelf`: base's box and the holder's corner, from the branch element's top left) measures
 * its place from its holder's corner: the span keeps that corner in the crop on both sides of the
 * centred element — else, brought up to its slot, the element fills the crop, its place's dimension has
 * nowhere to stand, and the drawing drops the element's lines whole (chapter 25, the title 91 → 200 px).
 */
export function lensSpan(
  rects: Record<Side, Rect | null>,
  self?: { was: Rect; origin: { x: number } } | null,
): number {
  // how far left of each version's element the holder's corner stands
  const reach = { base: self ? self.was.x - self.origin.x : 0, branch: self ? -self.origin.x : 0 };
  return Math.max(
    0,
    ...SIDES.map((side) => {
      const r = rects[side];
      return r ? r.w + 2 * Math.max(0, reach[side]) : 0;
    }),
  );
}

/**
 * Screen px over the element in its crop at scale `k`: the room, and the line for dimension lines when the lens draws them
 * (`room`; no line for words — none on the page).
 */
const roomAbove = (k: number, room: number): number => LENS_PAD * k + room;

/** A crop's height for the element `r` at scale `k`: the room above, the element, the room below. */
const cropH = (r: Rect, k: number, room: number): number =>
  roomAbove(k, room) + (r.h + LENS_PAD) * k + room;

/** The height of a crop: the taller of the elements at the crop's scale (with the room), at most `cap`. */
export function lensCropHeight(
  rects: (Rect | null)[],
  t: CropScale & { width: number },
  cap: number,
  empty: number,
): number {
  let h = 0;
  for (const r of rects)
    if (r)
      h = Math.max(
        h,
        cropH(r, lensScale({ ...t, slot: { x: 0, y: 0, w: t.width, h: 0 } }, r), t.room),
      );
  return Math.round(Math.min(cap, h || empty));
}

/** How far an element `size` long (at the crop's scale) is scrolled along a slot `room` long: 0 when it fits, else at most what is out. */
const scrolledBy = (by: number | undefined, size: number, room: number): number =>
  size > room ? Math.max(0, Math.min(by ?? 0, size - room)) : 0;

/** The most an element can be scrolled across its slot — what is wider than the slot; 0 when it fits. */
export function lensScrollMaxX(
  r: Rect,
  t: Pick<LensTarget, "zoom" | "slot" | "span" | "side">,
): number {
  const w = (r.w + LENS_PAD * 2) * lensScale(t, r);
  return Math.max(0, Math.round(w - t.slot.w));
}

/** The most an element can be scrolled in its slot — what is taller than the slot; 0 when it fits. */
export function lensScrollMax(
  r: Rect,
  t: Pick<LensTarget, "zoom" | "slot" | "room" | "span" | "side">,
): number {
  const h = cropH(r, lensScale(t, r), t.room);
  return Math.max(0, Math.round(h - t.slot.h));
}

/** The room kept round a change brought into view by `lensRevealScroll`. */
const REVEAL_MARGIN = 12;

/**
 * Where the crop must be scrolled for the change `kid` (its rect less the element's) to show whole — `current` if it
 * does already (or cannot: taller than the slot shows its top), else the least step to it.
 */
export function lensRevealScroll(
  t: Pick<LensTarget, "zoom" | "slot" | "room" | "span" | "side">,
  r: Rect,
  kid: Rect,
  current: number,
): number {
  const k = lensScale(t, r);
  const top = roomAbove(k, t.room) + kid.y * k;
  const bottom = top + kid.h * k;
  const max = lensScrollMax(r, t);
  let next = current;
  if (bottom + REVEAL_MARGIN > current + t.slot.h) next = bottom + REVEAL_MARGIN - t.slot.h;
  if (top - REVEAL_MARGIN < next) next = top - REVEAL_MARGIN;
  return Math.round(Math.max(0, Math.min(max, next)));
}

/**
 * Where a version's iframe goes so its element (`r`, in the iframe's viewport) sits in the slot at the crop's scale:
 * centred where it is narrower or lower than the slot, its top-left corner (with the room) at the slot's otherwise.
 * Only the slot shows (and the page above it, or the swipe's share of it).
 */
export function lensPlace(t: LensTarget, r: Rect): LensPlace {
  const k = lensScale(t, r);
  const w = (r.w + LENS_PAD * 2) * k;
  const h = cropH(r, k, t.room);
  const offX = w < t.slot.w ? (t.slot.w - w) / 2 : 0;
  const offY = h < t.slot.h ? (t.slot.h - h) / 2 : 0;
  const left = t.slot.x + offX - scrolledBy(t.scrollX, w, t.slot.w) - (r.x - LENS_PAD) * k;
  const top = t.slot.y + offY - scrolledBy(t.scroll, h, t.slot.h) - r.y * k + roomAbove(k, t.room);
  const xa = t.clipX?.from ?? t.slot.x;
  const xb = t.clipX?.to ?? t.slot.x + t.slot.w;
  const at = (x: number, y: number) => `${round((x - left) / k)}px ${round((y - top) / k)}px`;
  const rect = (y0: number, y1: number) => [at(xa, y0), at(xb, y0), at(xb, y1), at(xa, y1)];
  const above = t.above && t.above.to > t.above.from ? rect(t.above.from, t.above.to) : [];
  const clip = `polygon(${[...above, ...rect(t.slot.y, t.slot.y + t.slot.h)].join(", ")})`;
  return { left: round(left), top: round(top), k, clip };
}

/**
 * Where a change inside the element is in the crop, in the slot's own
 * pixels — `kid`, its rect less the element's top left (the snapshot's), placed as `lensPlace` places the element `r`
 * in the slot: the same scale, the same centring.
 */
export function lensKidBox(
  t: Pick<LensTarget, "zoom" | "slot" | "scroll" | "scrollX" | "room" | "span" | "side">,
  r: Rect,
  kid: Rect,
): Box {
  const k = lensScale(t, r);
  const w = (r.w + LENS_PAD * 2) * k;
  const h = cropH(r, k, t.room);
  const offX = w < t.slot.w ? (t.slot.w - w) / 2 : 0;
  const offY = h < t.slot.h ? (t.slot.h - h) / 2 : 0;
  return {
    x: round(offX - scrolledBy(t.scrollX, w, t.slot.w) + (LENS_PAD + kid.x) * k),
    y: round(offY - scrolledBy(t.scroll, h, t.slot.h) + roomAbove(k, t.room) + kid.y * k),
    w: round(kid.w * k),
    h: round(kid.h * k),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The scale a member's frame is drawn at to be at most `width` wide (never larger than the
 * page drew it): the widest member of either version decides, so every member keeps its size against the others.
 */
export function frameScale(
  frames: Record<Side, ReadonlyArray<{ box: { w: number } }>>,
  width: number,
): number {
  const widest = Math.max(1, ...[...frames.base, ...frames.branch].map((f) => f.box.w));
  return Math.max(0.05, Math.min(1, width / widest));
}
