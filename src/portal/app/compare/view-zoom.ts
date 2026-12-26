// The magnification of the versions and where the view stands in them (2026-12-08, variant A): «Fit» or 25…400 %, and the pan
// of a frame larger than its cell — the same for both versions, kept across Overlay ↔ split and base ↔ branch. The
// screen's own, like the split's axis: the session knows nothing of it, and the zoom never changes the window the site
// sees (the page is not laid out anew). `useViewLayout` is the one place the stage, the toolbar and the lens read the
// view's geometry from.
import { useSyncExternalStore } from "react";
import { showsSlowly } from "../../../compare/replay.js";
import type { Side } from "../../../types.js";
import { createStore } from "../store";
import { useDeviceScreen } from "./device";
import {
  aboveStrip,
  canvasScreen,
  clampZoom,
  type Pan,
  panAround,
  type SiteScreen,
  useStageSize,
  type ViewLayout,
  viewLayout,
  type Zoom,
  zoomStep,
} from "./geometry";
import { type CompareState, useCompare } from "./model";
import { useSplitAxis } from "./split-axis";

interface ViewZoom {
  zoom: Zoom;
  pan: Pan;
  /** The person's own zoom while a smaller one stands for an element larger than the cell (`followSelection`). */
  held?: Zoom;
  /** The view glides to the selection: when it started (ms), 0 — it does not. */
  glide?: number;
  /** Counts the scales `followSelection` set: the stage follows once more at the new one, to place the element. */
  refollow?: number;
}

const FIT: ViewZoom = { zoom: "fit", pan: { x: 0, y: 0 } };
const store = createStore<ViewZoom>(FIT);

export const useViewZoom = (): ViewZoom => useSyncExternalStore(store.subscribe, store.get);

/** The strip of a change's code stands under the site: open, and not away for the slow show. */
export const stripUp = (s: Pick<CompareState, "changeCode" | "scenarios">): boolean =>
  s.changeCode !== null && !showsSlowly(s.scenarios);

/** The view with the strip of code over the stage's lower part (geometry.ts `aboveStrip`); null — no strip stands there. */
function useAboveStrip(full: ViewLayout & { screen: SiteScreen }) {
  const { state } = useCompare();
  const size = useStageSize();
  const axis = useSplitAxis();
  if (!stripUp(state)) return null;
  const { mode, top, showing, uncovered } = state;
  // What a show has just brought there is where the show says; it is the same place after.
  const at = showing?.kind === "place" ? showing.rects : uncovered;
  const view = { mode, axis, bezel: !!full.screen.frame };
  return aboveStrip(
    full,
    size,
    view,
    mode === "split" ? [at?.base ?? null, at?.branch ?? null] : [at?.[top] ?? null, null],
  );
}

/** The px of each version's window left above the strip; null — it does not stand there. */
export function useStripRooms(): Record<Side, number> | null {
  const above = useAboveStrip(useFullLayout());
  const { mode } = useCompare().state;
  return above && { base: above.rooms[0], branch: above.rooms[mode === "split" ? 1 : 0] };
}

/** The layout the view has now, over the strip of code while it stands. */
export function useViewLayout(): ViewLayout & { screen: SiteScreen } {
  const full = useFullLayout();
  const above = useAboveStrip(full);
  return above ? { ...above.layout, screen: full.screen } : full;
}

/** As if nothing stood over it: the stage, the site's window (a device, a desktop size or the canvas), the view and the zoom. */
export function useFullLayout(): ViewLayout & { screen: SiteScreen } {
  const { state } = useCompare();
  const size = useStageSize();
  const axis = useSplitAxis();
  const device = useDeviceScreen();
  const { zoom, pan } = useViewZoom();
  const screen: SiteScreen = device ?? canvasScreen(size);
  return { ...viewLayout(size, screen, state.mode, axis, zoom, pan), screen };
}

/**
 * What the person does to the zoom. Each takes the layout the view has now (`useViewLayout`), so a step is the next one
 * from the scale on screen and a zoom «around» a point keeps that point of the page under it.
 */
export const viewZoom = {
  get: store.get,
  subscribe: store.subscribe,
  /** Back to «Fit» (⌘ 0): the pan with it. */
  fit: () => store.set({ ...FIT, held: undefined }),
  /** To the scale `k` (clamped), the point `at` (the stage's px) staying where it is; none — the cell's centre. */
  to(l: ViewLayout, k: number, at?: { x: number; y: number }) {
    const next = clampZoom(k);
    if (Math.abs(next - l.k) < 1e-4) return;
    store.set({ zoom: next, pan: panAround(l, next, at), held: undefined });
  },
  /** One step up or down (⌘ + / ⌘ −, the toolbar's + and −). */
  step(l: ViewLayout, dir: 1 | -1, at?: { x: number; y: number }) {
    viewZoom.to(l, zoomStep(l.k, dir), at);
  },
  /** The pan moved by `dx`, `dy` screen px (space + drag, the mini-map); held in the frame by the layout. */
  move(l: ViewLayout, dx: number, dy: number) {
    if (l.room.x <= 0 && l.room.y <= 0) return;
    store.set({
      zoom: store.get().zoom === "fit" ? l.k : store.get().zoom,
      pan: {
        x: Math.min(l.room.x, Math.max(0, l.pan.x + dx)),
        y: Math.min(l.room.y, Math.max(0, l.pan.y + dy)),
      },
    });
  },
};

/** How long the view glides to the selection, ms (the stage animates the frames' place for that long). */
export const GLIDE_MS = 260;
/** An element fits its cell when it takes at most this share of it. */
const FITS = 0.92;

/**
 * The selection moved to an element: where it ended up in the window (`r`, CSS px), in the view's cell `n`. The view zoomed
 * past its cell glides so the element stands in the cell's middle when it is not wholly in view. An element larger than the
 * cell at this scale gets the scale it fits at, never larger than the one on screen and never below «Fit» — for this element
 * only: the next element that fits at the person's own scale gets that scale back. The scale is never raised past the person's:
 * a small element has the lens.
 */
export function followSelection(
  l: ViewLayout,
  n: 0 | 1,
  r: { x: number; y: number; w: number; h: number },
) {
  const now = store.get();
  const cell = l.cells[n];
  const fitsAt = (k: number) => r.w * k <= cell.w * FITS && r.h * k <= cell.h * FITS;
  // The person's own scale back, once this element fits at it.
  if (now.held !== undefined) {
    const own = now.held === "fit" ? l.fit : now.held;
    if (own > l.k + 1e-4 && fitsAt(own))
      return store.set({ zoom: now.held, held: undefined, refollow: (now.refollow ?? 0) + 1 });
  }
  if (!fitsAt(l.k)) {
    const k = Math.max(l.fit, Math.min(l.k, (cell.w * FITS) / r.w, (cell.h * FITS) / r.h));
    if (k < l.k - 1e-4)
      return store.set({ zoom: k, held: now.held ?? now.zoom, refollow: (now.refollow ?? 0) + 1 });
  }
  if (l.room.x <= 0 && l.room.y <= 0) return;
  const f = l.frames[n];
  const box = { x: f.left + r.x * l.k, y: f.top + r.y * l.k, w: r.w * l.k, h: r.h * l.k };
  const inView =
    box.x >= cell.left - 0.5 &&
    box.x + box.w <= cell.left + cell.w + 0.5 &&
    box.y >= cell.top - 0.5 &&
    box.y + box.h <= cell.top + cell.h + 0.5;
  if (inView) return;
  const clamp = (v: number, most: number) => Math.min(most, Math.max(0, v));
  const pan = {
    x: clamp(l.pan.x + box.x + box.w / 2 - (cell.left + cell.w / 2), l.room.x),
    y: clamp(l.pan.y + box.y + box.h / 2 - (cell.top + cell.h / 2), l.room.y),
  };
  if (Math.abs(pan.x - l.pan.x) < 0.5 && Math.abs(pan.y - l.pan.y) < 0.5) return;
  store.set({ zoom: now.zoom === "fit" ? l.k : now.zoom, pan, glide: Date.now() });
  setTimeout(() => {
    if (Date.now() - (store.get().glide ?? 0) >= GLIDE_MS) store.set({ glide: 0 });
  }, GLIDE_MS + 20);
}
