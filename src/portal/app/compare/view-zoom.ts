// The magnification of the versions and where the view stands in them (2026-12-08, variant A): «Fit» or 25…400 %, and the pan
// of a frame larger than its cell — the same for both versions, kept across Overlay ↔ split and base ↔ branch. The
// screen's own, like the split's axis: the session knows nothing of it, and the zoom never changes the window the site
// sees (the page is not laid out anew). `useViewLayout` is the one place the stage, the toolbar and the lens read the
// view's geometry from.
import { useSyncExternalStore } from "react";
import { createStore } from "../store";
import { useDeviceScreen } from "./device";
import {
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
import { useCompare } from "./model";
import { useSplitAxis } from "./split-axis";

interface ViewZoom {
  zoom: Zoom;
  pan: Pan;
}

const FIT: ViewZoom = { zoom: "fit", pan: { x: 0, y: 0 } };
const store = createStore<ViewZoom>(FIT);

export const useViewZoom = (): ViewZoom => useSyncExternalStore(store.subscribe, store.get);

/** The layout the view has now: the stage, the site's window (a device, a desktop size or the canvas), the view and the zoom. */
export function useViewLayout(): ViewLayout & { screen: SiteScreen } {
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
  fit: () => store.set(FIT),
  /** To the scale `k` (clamped), the point `at` (the stage's px) staying where it is; none — the cell's centre. */
  to(l: ViewLayout, k: number, at?: { x: number; y: number }) {
    const next = clampZoom(k);
    if (Math.abs(next - l.k) < 1e-4) return;
    store.set({ zoom: next, pan: panAround(l, next, at) });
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
