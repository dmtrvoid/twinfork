// The stage's geometry, shared by the stage (which lays the iframes out) and the toolbar
// (whose scale menu shows the width the site sees at each scale). The stage's size is
// kept in a module-level store — there is one stage per screen — rather than in the compare
// state: it is a measurement, not something the session decides, and the fixtures and the
// scenario harness build compare states without a stage.
import { useSyncExternalStore } from "react";
import type { Rect } from "../../../compare/protocol.js";
import { LENS_MIN_BAND, LENS_PAD, LENS_PAGE_SHARE, LENS_UNDER_MIN } from "../../../text/rules.js";
import { SIDES, type Side } from "../../../types.js";
import { createStore } from "../store";
import { BEZEL } from "./device";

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

export interface DeviceBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A version's cell in the stage: where it may draw, from the stage's top-left. */
export interface CellBox {
  left: number;
  top: number;
  w: number;
  h: number;
}

/**
 * The cells of the view: Overlay — one, the whole stage (both versions share it; a device's bezel keeps a `GAP` round it);
 * split — each version its own, across the stage or stacked, the version's label in the row above it.
 */
function viewCells(
  size: StageSize,
  mode: "overlay" | "split",
  axis: SplitAxis = "side",
  bezel = false,
): [CellBox, CellBox] {
  if (mode !== "split") {
    const one = bezel
      ? { left: GAP, top: GAP, w: Math.max(1, size.w - GAP * 2), h: Math.max(1, size.h - GAP * 2) }
      : { left: 0, top: 0, w: Math.max(1, size.w), h: Math.max(1, size.h) };
    return [one, one];
  }
  const side = axis === "side";
  const w = Math.max(1, side ? (size.w - GAP * 3) / 2 : size.w - GAP * 2);
  const h = Math.max(1, side ? size.h - GAP * 2 - LABEL : (size.h - GAP * 3 - LABEL * 2) / 2);
  return side
    ? [
        { left: GAP, top: GAP + LABEL, w, h },
        { left: GAP * 2 + w, top: GAP + LABEL, w, h },
      ]
    : [
        { left: GAP, top: GAP + LABEL, w, h },
        { left: GAP, top: GAP * 2 + LABEL * 2 + h, w, h },
      ];
}

// ---- the window the site sees, and the zoom ----

/**
 * The magnification of the versions (2026-12-08, variant A): «Fit» — the site's window into its cell, never above 1; a
 * number — that many screen px per site px. It never changes the window the site sees: the page does not lay itself out
 * anew under it.
 */
export type Zoom = "fit" | number;
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;
/** The steps of − and + (⌘ − / ⌘ +), as a browser has them. */
export const ZOOM_STEPS: readonly number[] = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4,
];
export const clampZoom = (k: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k));

/** The next step up (`+1`) or down (`-1`) from the scale `k` the view is drawn at. */
export function zoomStep(k: number, dir: 1 | -1): number {
  const eps = 0.005;
  if (dir > 0) return ZOOM_STEPS.find((s) => s > k + eps) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((s) => s < k - eps) ?? ZOOM_MIN;
}

/** How far the view is moved into a frame larger than its cell, screen px from the frame's top-left; the same for both cells. */
export interface Pan {
  x: number;
  y: number;
}

/** The window the site sees and how it is drawn: a device's screen (in its bezel or bare), a desktop size, or the canvas. */
export interface SiteScreen {
  /** The whole screen, CSS px (a status bar included). */
  w: number;
  h: number;
  /** Drawn in a device's bezel. */
  frame: boolean;
  /** The status bar over the top of the screen, CSS px: the page begins under it. */
  bar?: number;
}

/** The canvas as the site's window: the stage's own size, the same in Overlay and side by side (2026-12-14, B3-4). */
export const canvasScreen = (size: StageSize): SiteScreen => ({
  w: Math.max(1, Math.round(size.w)),
  h: Math.max(1, Math.round(size.h)),
  frame: false,
});

export interface ViewLayout {
  /** The scale the versions are drawn at. */
  k: number;
  /** The scale «Fit» gives. */
  fit: number;
  /** The window the site sees: the screen under its status bar. */
  width: number;
  height: number;
  /** Each version's cell: where it may draw. Overlay — the one cell, twice. */
  cells: [CellBox, CellBox];
  /** Each version's page, top-left in the stage (the iframe's own corner): under the status bar, if the device has one. */
  frames: [{ left: number; top: number }, { left: number; top: number }];
  /** Each version's screen with its bezel, the stage's px: may reach past its cell when zoomed in. */
  outer: [DeviceBox, DeviceBox];
  /** The pan, held inside what the frame has past its cell. */
  pan: Pan;
  /** How far the view can be moved across and down; 0 — the frame fits its cell that way. */
  room: Pan;
}

/**
 * The view's geometry: the site's window at `k` in each cell. Smaller than its cell — centred across; down, a device's
 * bezel is centred and a bare window stands at the cell's top (its end is the end of the site's window, said under it).
 * Larger — moved by `pan`, the same in both cells, held so the frame always covers its cell.
 */
export function viewLayout(
  size: StageSize,
  screen: SiteScreen,
  mode: "overlay" | "split",
  axis: SplitAxis = "side",
  zoom: Zoom = "fit",
  pan: Pan = { x: 0, y: 0 },
): ViewLayout {
  const b = screen.frame ? BEZEL : 0;
  const cells = viewCells(size, mode, axis, screen.frame);
  const c0 = cells[0];
  const fit = Math.max(0.05, Math.min(1, (c0.w - b * 2) / screen.w, (c0.h - b * 2) / screen.h));
  const k = zoom === "fit" ? fit : clampZoom(zoom);
  const fw = screen.w * k + b * 2;
  const fh = screen.h * k + b * 2;
  const room = { x: Math.max(0, fw - c0.w), y: Math.max(0, fh - c0.h) };
  const held = {
    x: Math.min(room.x, Math.max(0, pan.x)),
    y: Math.min(room.y, Math.max(0, pan.y)),
  };
  const x0 = room.x > 0 ? -held.x : (c0.w - fw) / 2;
  const y0 = room.y > 0 ? -held.y : screen.frame ? (c0.h - fh) / 2 : 0;
  const outerOf = (c: CellBox): DeviceBox => ({
    left: c.left + x0,
    top: c.top + y0,
    width: fw,
    height: fh,
  });
  const outer: [DeviceBox, DeviceBox] = [outerOf(cells[0]), outerOf(cells[1])];
  const bar = screen.bar ?? 0;
  const frameOf = (o: DeviceBox) => ({ left: o.left + b, top: o.top + b + bar * k });
  return {
    k,
    fit,
    width: screen.w,
    height: screen.h - bar,
    cells,
    frames: [frameOf(outer[0]), frameOf(outer[1])],
    outer,
    pan: held,
    room,
  };
}

/** What of a version's page shows in its cell, the stage's px (empty — none of it). */
export function visibleBox(l: ViewLayout, n: 0 | 1): DeviceBox {
  const c = l.cells[n];
  const f = l.frames[n];
  const left = Math.max(c.left, f.left);
  const top = Math.max(c.top, f.top);
  const right = Math.min(c.left + c.w, f.left + l.width * l.k);
  const bottom = Math.min(c.top + c.h, f.top + l.height * l.k);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/**
 * The view while the lens stands under it: the device's bezel and status bar are not drawn then, so each page begins at its
 * cell's top — where a device stood lower, centred in its cell, the room over the band would be spent on nothing.
 */
export function lensLayout(l: ViewLayout): ViewLayout {
  const up = ([0, 1] as const).map((n) => Math.max(0, l.frames[n].top - l.cells[n].top));
  const moved = <T extends { top: number }>([a, b]: [T, T]): [T, T] => [
    { ...a, top: a.top - (up[0] ?? 0) },
    { ...b, top: b.top - (up[1] ?? 0) },
  ];
  return { ...l, frames: moved(l.frames), outer: moved(l.outer) };
}

/** The tallest the band may be by itself: what is left under the page's own share of the stage (`LENS_PAGE_SHARE`). */
export const lensBandMost = (size: StageSize, roomTop: number): number =>
  Math.max(LENS_MIN_BAND, size.h * (1 - LENS_PAGE_SHARE) - roomTop);

/**
 * The lens under the site: where its band's top stands — right under the site's window (the lowest of the `count`
 * versions shown) when at least `LENS_UNDER_MIN` px are left there, else that much above the stage's foot, over the window's
 * lower part — or as much as the band `need`s, if more, up to `lensBandMost`; never above `roomTop` (the halves' labels).
 */
export function lensUnderTop(
  size: StageSize,
  l: ViewLayout,
  count: 1 | 2,
  roomTop: number,
  need = 0,
): number {
  let foot = 0;
  for (const n of count === 2 ? ([0, 1] as const) : ([0] as const)) {
    const v = visibleBox(l, n);
    foot = Math.max(foot, v.top + v.height);
  }
  return Math.max(
    roomTop,
    Math.min(
      foot + GAP / 2,
      size.h - Math.max(LENS_UNDER_MIN, Math.min(need, lensBandMost(size, roomTop))),
    ),
  );
}

/**
 * The window's px above the band in cell `n` (the element is centred there); null — the band stands under the whole window.
 */
export function lensRoomAbove(l: ViewLayout, n: 0 | 1, top: number): number | null {
  const v = visibleBox(l, n);
  if (top >= v.top + v.height - 0.5) return null;
  return Math.max(0, (top - l.frames[n].top) / l.k);
}

/** The strip of a change's code takes the stage's lower part from this share of its height. */
const STRIP_FROM = 0.48;
/** Where the strip's top stands, the stage's px. */
export const stripTop = (size: StageSize): number => Math.round(size.h * STRIP_FROM);
/** The place of the change keeps this far from the edges of what is left of its cell. */
const PLACE_MARGIN = 8;

/**
 * The view over the strip of code: the same cells in what is left of the stage above it, the versions at the scale they had —
 * the site's window is not laid out anew. A page brings the change's place up as far as it scrolls (`uncover`); `places` —
 * where it stands then, per cell, CSS px of the window: what is still under the strip is brought out by moving the version
 * itself. `rooms` — the px of each window that show, for the page to bring the place into.
 */
export function aboveStrip(
  l: ViewLayout,
  size: StageSize,
  view: { mode: "overlay" | "split"; axis: SplitAxis; bezel: boolean },
  places: readonly [Rect | null, Rect | null],
): { layout: ViewLayout; rooms: [number, number] } {
  const cells = viewCells({ w: size.w, h: stripTop(size) }, view.mode, view.axis, view.bezel);
  // Stacked, the lower cell itself moves up.
  const tops = ([0, 1] as const).map((n) => l.frames[n].top + cells[n].top - l.cells[n].top);
  const by = ([0, 1] as const).map((n) => {
    const c = cells[n];
    const r = places[n];
    const top = tops[n] ?? 0;
    const cellMoved = c.top - l.cells[n].top;
    if (!r) return cellMoved;
    const [from, to] = [c.top + PLACE_MARGIN, c.top + c.h - PLACE_MARGIN];
    const [a, b] = [top + r.y * l.k, top + (r.y + r.h) * l.k];
    const up = b - a > to - from || a < from ? a - from : Math.max(0, b - to);
    // Down only by what of the version is past the cell's top: nothing of the canvas opens over it.
    return cellMoved - Math.max(up, Math.min(0, top - c.top));
  });
  const moved = <T extends { top: number }>([a, b]: [T, T]): [T, T] => [
    { ...a, top: a.top + (by[0] ?? 0) },
    { ...b, top: b.top + (by[1] ?? 0) },
  ];
  const room = (n: 0 | 1) =>
    Math.max(0, Math.min(l.height, Math.round((cells[n].top + cells[n].h - (tops[n] ?? 0)) / l.k)));
  return {
    layout: { ...l, cells, frames: moved(l.frames), outer: moved(l.outer) },
    rooms: [room(0), room(1)],
  };
}

/** `visibleBox` as an iframe's `clip-path` in its own (unscaled) px: the page past its cell is not drawn over the next one. */
export function cellClip(l: ViewLayout, n: 0 | 1): string | undefined {
  const c = l.cells[n];
  const f = l.frames[n];
  const r = (v: number) => Math.max(0, Math.round((v / l.k) * 100) / 100);
  const top = r(c.top - f.top);
  const left = r(c.left - f.left);
  const right = r(f.left + l.width * l.k - (c.left + c.w));
  const bottom = r(f.top + l.height * l.k - (c.top + c.h));
  return top || left || right || bottom
    ? `inset(${top}px ${right}px ${bottom}px ${left}px)`
    : undefined;
}

/**
 * The pan that keeps the point under `at` (the stage's px) where it is when the view goes from `l` to the scale `next` —
 * the zoom «around the pointer». A point outside both cells — the first cell's centre.
 */
export function panAround(l: ViewLayout, next: number, at?: { x: number; y: number }): Pan {
  const n = at && inCell(l.cells[1], at) && !inCell(l.cells[0], at) ? 1 : 0;
  const c = l.cells[n];
  const p = at && inCell(c, at) ? at : { x: c.left + c.w / 2, y: c.top + c.h / 2 };
  const o = l.outer[n];
  // the point in the screen's own px (the bezel scales with nothing: it is a few px)
  const sx = (p.x - o.left) / l.k;
  const sy = (p.y - o.top) / l.k;
  return { x: sx * next - (p.x - c.left), y: sy * next - (p.y - c.top) };
}

const inCell = (c: CellBox, p: { x: number; y: number }) =>
  p.x >= c.left && p.x <= c.left + c.w && p.y >= c.top && p.y <= c.top + c.h;

// ---- the lens ----
// The band opens over the element and is cut like the canvas side by side: the base crop under the base
// half, the branch crop under the branch half — in Overlay too; stacked (split-axis.ts) — the base crop over the
// branch's, each across the canvas. The crops are the versions' own iframes, moved and scaled over the band's slots
// (stage.tsx): live, never screenshots.

/**
 * The crops' zoom (2026-12-08, variant A): «Fit» — the element brought to its slot, at most `LENS_FIT_MAX` times the site's
 * own pixels (a wide one shrunk to it); a number — that many screen px per site px, the steps 2× · 4× · 8× or a pinch's.
 */
export type LensZoom = "fit" | number;
export const LENS_ZOOMS: readonly LensZoom[] = ["fit", 2, 4, 8];
export const LENS_ZOOM_MIN = 0.5;
export const LENS_ZOOM_MAX = 8;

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
 * The crops' columns, from the canvas's left edge: side by side — the halves of `viewCells`; stacked — each across
 * the canvas, as its cells. The lens's in Overlay too.
 */
export function lensColumns(
  size: StageSize,
  axis: SplitAxis = "side",
): { left: number; width: number }[] {
  return viewCells(size, "split", axis).map((c) => ({ left: c.left, width: c.w }));
}

/** Two crops one over the other take at most this share of the canvas; taller — side by side, shrunk, whole. */
const STACK_SHARE = 0.6;

/**
 * How the lens cuts the canvas: as the split does (`axis`) — but an element too wide for its half at the site's own size
 * stands one version over the other, across the canvas, as large as the page has it, while the two fit. The same at any
 * zoom: the crops do not change places under «130 %».
 */
export function lensAxis(
  size: StageSize,
  axis: SplitAxis,
  rects: Rects,
  t: Omit<CropScale, "zoom">,
): SplitAxis {
  const side = lensColumns(size)[0];
  const across = lensColumns(size, "stacked")[0];
  const all = [rects.base, rects.branch].filter((r): r is Rect => !!r);
  if (axis === "stacked" || !side || !across) return axis;
  if (Math.max(0, ...all.map((r) => r.w)) + LENS_PAD * 2 <= side.width) return axis;
  const both = all.reduce(
    (h, r) => h + lensCropHeight([r], { ...t, zoom: "fit", width: across.width }, Infinity, 0),
    0,
  );
  return both <= size.h * STACK_SHARE ? "stacked" : axis;
}

/**
 * Where the room over the band starts on the canvas: its top; in split view under the row of the labels («Before ·
 * base» / «After · branch», drawn only there — the stage's frames start under it too; stacked, the upper cell's label,
 * the same row: `viewCells`' first cell).
 */
export const lensRoomTop = (view: { mode: "overlay" | "split" }): number =>
  view.mode === "split" ? GAP + LABEL : 0;

/**
 * The versions whose page shows over the band, dimmed: both side by side (each over its own half); stacked — only the
 * upper crop's (`stackedLead`): both are across the canvas, the other's would draw over it.
 */
export const overBand = (rects: Rects, axis: SplitAxis = "side"): ("base" | "branch")[] =>
  axis === "stacked" ? [stackedLead(rects)] : ["base", "branch"];

/**
 * Stacked, the version the band stands under (in the upper cell) and whose page shows above it, dimmed: base, or the
 * branch where base has no element. The other's page above would draw over it.
 */
export const stackedLead = (rects: Rects): "base" | "branch" =>
  rects.base || !rects.branch ? "base" : "branch";

/**
 * How a crop draws its element: its zoom, «Fit» or site px × 2 / 4 / 8 (`lensScale`), the line it keeps over and under the element for the
 * dimension lines of its changes, and the span its fit is taken
 * from (`lensSpan`). One set: every place that sizes or places a crop takes all three, so the stage, the crops and the band
 * never disagree on the crop's height.
 */
export interface CropScale {
  zoom: LensZoom;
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
  /**
   * The version's iframe, site px: a slot larger than the element shows the page round it, never past the page's edge.
   */
  page?: { w: number; h: number };
}

/** What the stage needs of a slot to put a version's iframe over it (screen coordinates). */
export interface LensTarget extends CropScale {
  /** The slot the element goes into. */
  slot: Box;
  /** The page above the element shows here too, dimmed (the band's side view): the screen y range. */
  above?: { from: number; to: number };
  /** The page below the band (stacked: the lower crop's version goes on under it), dimmed: the screen y range. */
  below?: { from: number; to: number };
  /** How far the element is scrolled in its slot (it is taller than the slot), in slot pixels; clamped by `lensPlace`. */
  scroll?: number;
  /** How far the element is scrolled across its slot (wider than the slot when zoomed in), slot pixels; clamped by `lensPlace`. */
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
 * The crop's scale for an element in a slot: at «Fit» the element (the wider of the two versions', `span`) across the
 * slot, at most `LENS_FIT_MAX` times the site's own pixels — a wide one is shrunk to the slot; a number is the site's
 * pixels times it, whatever the slot (the crop scrolls across and down then).
 */
const lensScale = (t: Pick<LensTarget, "zoom" | "slot" | "span" | "side">, r: Rect): number =>
  t.zoom === "fit"
    ? Math.min(
        LENS_FIT_MAX,
        Math.max(0, t.slot.w - 2 * (t.side ?? 0)) / (Math.max(t.span, r.w) + LENS_PAD * 2),
      )
    : t.zoom;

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

/**
 * The room kept over and under the element in its slot, past its own `LENS_PAD`: the lines' (`t.room`), or half of what the slot
 * has beside the element where it fits without that room, or without the pad too (less than 0) — an element that fits is
 * shown whole, not cut by the air over it.
 */
function roomIn(t: Pick<LensTarget, "zoom" | "slot" | "room" | "span" | "side">, r: Rect): number {
  const k = lensScale(t, r);
  if (r.h * k > t.slot.h) return t.room;
  return Math.min(t.room, (t.slot.h - (r.h + 2 * LENS_PAD) * k) / 2);
}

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
  const h = cropH(r, lensScale(t, r), roomIn(t, r));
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
  const top = roomAbove(k, roomIn(t, r)) + kid.y * k;
  const bottom = top + kid.h * k;
  const max = lensScrollMax(r, t);
  let next = current;
  if (bottom + REVEAL_MARGIN > current + t.slot.h) next = bottom + REVEAL_MARGIN - t.slot.h;
  if (top - REVEAL_MARGIN < next) next = top - REVEAL_MARGIN;
  return Math.round(Math.max(0, Math.min(max, next)));
}

/**
 * The element's offset in a slot `slot` long, along one axis: where it is wanted (`want`) — moved so the page's edges
 * stay out of the slot, the page `page` long with `before` px of it before the element; never so far that the element
 * (with its room) leaves the slot: between 0 and `room`.
 */
const pageOffset = (
  want: number,
  before: number,
  slot: number,
  room: number,
  page?: number,
): number => {
  let by = want;
  if (page !== undefined) by = Math.min(before, Math.max(by, before + slot - page));
  // the element itself stays whole in the slot, the page's edge or not
  return Math.max(0, Math.min(by, room));
};

/** `pageOffset` across and down: the element in its slot, the page round it filling the slot where it can. */
function offsets(
  t: Pick<LensTarget, "zoom" | "slot" | "room" | "span" | "side" | "page">,
  r: Rect,
  k: number,
  w: number,
  h: number,
) {
  const pw = t.page && t.page.w * k;
  const ph = t.page && t.page.h * k;
  return {
    offX: pageOffset((t.slot.w - w) / 2, (r.x - LENS_PAD) * k, t.slot.w, t.slot.w - w, pw),
    offY: pageOffset(
      (t.slot.h - h) / 2,
      r.y * k - roomAbove(k, roomIn(t, r)),
      t.slot.h,
      t.slot.h - h,
      ph,
    ),
  };
}

/**
 * Where a version's iframe goes so its element (`r`, in the iframe's viewport) sits in the slot at the crop's scale:
 * centred where it is narrower or lower than the slot, its top-left corner (with the room) at the slot's otherwise.
 * Only the slot shows (and the page above it, or the swipe's share of it).
 */
export function lensPlace(t: LensTarget, r: Rect): LensPlace {
  const k = lensScale(t, r);
  const w = (r.w + LENS_PAD * 2) * k;
  const h = cropH(r, k, roomIn(t, r));
  const { offX, offY } = offsets(t, r, k, w, h);
  const left = t.slot.x + offX - scrolledBy(t.scrollX, w, t.slot.w) - (r.x - LENS_PAD) * k;
  const top =
    t.slot.y + offY - scrolledBy(t.scroll, h, t.slot.h) - r.y * k + roomAbove(k, roomIn(t, r));
  const xa = t.clipX?.from ?? t.slot.x;
  const xb = t.clipX?.to ?? t.slot.x + t.slot.w;
  // Never past the page's own edges: a page shorter than its slot ends there (the window the site sees is the canvas's
  // since 2026-12-14 — a tall element's slot can be taller than the page at the crop's scale).
  const inPage = (v: number, end?: number) =>
    end === undefined ? v : Math.min(end, Math.max(0, v));
  const at = (x: number, y: number) =>
    `${round(inPage((x - left) / k, t.page?.w))}px ${round(inPage((y - top) / k, t.page?.h))}px`;
  const rect = (y0: number, y1: number) => [at(xa, y0), at(xb, y0), at(xb, y1), at(xa, y1)];
  const part = (y?: { from: number; to: number }) => (y && y.to > y.from ? rect(y.from, y.to) : []);
  // The slot last: its four points are the crop's box.
  const clip = `polygon(${[...part(t.above), ...part(t.below), ...rect(t.slot.y, t.slot.y + t.slot.h)].join(", ")})`;
  return { left: round(left), top: round(top), k, clip };
}

/**
 * Where a change inside the element is in the crop, in the slot's own
 * pixels — `kid`, its rect less the element's top left (the snapshot's), placed as `lensPlace` places the element `r`
 * in the slot: the same scale, the same centring.
 */
export function lensKidBox(
  t: Pick<LensTarget, "zoom" | "slot" | "scroll" | "scrollX" | "room" | "span" | "side" | "page">,
  r: Rect,
  kid: Rect,
): Box {
  const k = lensScale(t, r);
  const w = (r.w + LENS_PAD * 2) * k;
  const h = cropH(r, k, roomIn(t, r));
  const { offX, offY } = offsets(t, r, k, w, h);
  return {
    x: round(offX - scrolledBy(t.scrollX, w, t.slot.w) + (LENS_PAD + kid.x) * k),
    y: round(offY - scrolledBy(t.scroll, h, t.slot.h) + roomAbove(k, roomIn(t, r)) + kid.y * k),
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

/** A wheel's px into a scale's factor: a pinch says a few px a frame, a mouse's ⌘ + wheel ~100 a notch (capped at 60). */
export const wheelFactor = (dy: number) => Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.01);
