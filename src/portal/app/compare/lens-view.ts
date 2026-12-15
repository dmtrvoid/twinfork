// How the person looks into the lens: the view (Side by side / Swipe on a wide
// window; Stacked / Side by side / Swipe in the narrow sheet), the zoom, the swipe's curtain
// and the row J / K stand on. The screen's own, not the session's: nothing of it goes to the review or the versions.
// The lens itself (which item is in it) is the session's `state.lens`, opened by the item's uid.
import { useSyncExternalStore } from "react";
import { createStore } from "../store";
import { LENS_ZOOM_MAX, LENS_ZOOM_MIN, LENS_ZOOMS, type LensZoom } from "./geometry";
import type { CompareActions } from "./model";

type WideView = "side" | "swipe";
type NarrowView = "stacked" | "side" | "swipe";

export interface LensView {
  wide: WideView;
  narrow: NarrowView;
  zoom: LensZoom;
  /** Where the curtain stands, 0…1 of the frame from its left. */
  at: number;
  /** How far the crops are scrolled, in the crops' own pixels from their top (an element taller than its crop). */
  scroll: number;
  /**
   * How far the crops are scrolled across, in the crops' own pixels from their left: an element wider than its crop at
   * a zoom past its fit (its right part could not be reached otherwise). The wheel across, or Shift + the wheel.
   */
  scrollX: number;
  /** The band's height the person dragged it to; null — its own (right under the element). */
  band: number | null;
  /** The row J / K stand on (a change's id); null — none yet. */
  row: string | null;
  /**
   * What was said at a row and refused — said under that row until the next word at a row
   * or a step of J / K (lens-rows.ts `markAtRow`); null — none.
   */
  refusal: { row: string; text: string } | null;
}

export const lensView = createStore<LensView>({
  wide: "side",
  narrow: "stacked",
  zoom: "fit",
  at: 0.5,
  scroll: 0,
  scrollX: 0,
  band: null,
  row: null,
  refusal: null,
});

export const useLensView = (): LensView => useSyncExternalStore(lensView.subscribe, lensView.get);

/** Open the lens of an item, or close it (null): the row starts anew either way. */
export function openLens(actions: Pick<CompareActions, "openLens">, uid: string | null) {
  lensView.set({ row: null, refusal: null, scroll: 0, scrollX: 0 });
  actions.openLens(uid);
}

/** Open the lens of a group (its key), or close the lens (null): the row starts anew either way. */
export function openGroupLens(actions: Pick<CompareActions, "openGroupLens">, key: string | null) {
  lensView.set({ row: null, refusal: null, scroll: 0, scrollX: 0 });
  actions.openGroupLens(key);
}

/** J / K in the lens: the next / previous of its rows; they stop at the ends. */
export function stepRow(ids: readonly string[], by: 1 | -1) {
  if (!ids.length) return;
  const at = ids.indexOf(lensView.get().row ?? "");
  const next =
    at < 0 ? (by > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, at + by));
  lensView.set({ row: ids[next] ?? null, refusal: null });
}

/** ← → move the swipe's curtain by a tenth of the frame. */
const CURTAIN_STEP = 0.1;
export function moveCurtain(by: 1 | -1) {
  const at = Math.round((lensView.get().at + by * CURTAIN_STEP) * 100) / 100;
  lensView.set({ at: Math.min(1, Math.max(0, at)) });
}

/**
 * ⌘ + / ⌘ − with the lens open: the next step of Fit · 2× · 4× · 8× up or down from where the zoom is (a pinch's zoom between
 * two steps goes to the nearer one that way); 0 — back to Fit. The crops start at their top again.
 */
export function lensZoomStep(by: 1 | -1 | 0) {
  const z = lensView.get().zoom;
  const steps = LENS_ZOOMS.filter((s): s is number => s !== "fit");
  let next: LensZoom = "fit";
  if (by > 0)
    next = z === "fit" ? (steps[0] ?? "fit") : (steps.find((s) => s > z + 0.01) ?? LENS_ZOOM_MAX);
  else if (by < 0 && z !== "fit") next = [...steps].reverse().find((s) => s < z - 0.01) ?? "fit";
  if (next !== z) lensView.set({ zoom: next, scroll: 0, scrollX: 0 });
}

/** A pinch over the band: the crops' scale `from` (on screen now) times `factor`, held in 0.5…8× of the site's pixels. */
export function lensPinch(from: number, factor: number) {
  const next = Math.min(LENS_ZOOM_MAX, Math.max(LENS_ZOOM_MIN, from * factor));
  lensView.set({ zoom: Math.round(next * 100) / 100 });
}
