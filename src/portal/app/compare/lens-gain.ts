// What the lens would add to an element: the scale it can show the whole element at, against the scale the page draws it at
// now. The lens that opens by itself goes by it (auto-lens.ts): an element the page already shows as large stays on the page.
// The band's own measures are here too — the lens (Lens.tsx) and this estimate of it take the same numbers.
import { LENS_PAD } from "../../../text/rules.js";
import {
  GAP,
  LENS_FIT_MAX,
  lensAxis,
  lensBandMost,
  lensColumns,
  lensRoomTop,
  type SplitAxis,
  type StageSize,
} from "./geometry";

/** The band's head before it is measured, and what it keeps under its crops at least: three rows and the decision's buttons. */
export const LENS_HEAD = 44;
export const LENS_TAIL = 150;
/** The least room the crops keep of a band the page over it holds low: a low element with its lines; the list under them scrolls. */
export const LEAST_CROP = 160;
/** The most of the canvas a crop takes, and each of two crops one over the other. */
export const CROP_SHARE = 0.5;
export const STACKED_CROP = 0.3;

/** The larger box of the element's two versions; null — neither draws it. */
export interface LargestBox {
  w: number;
  h: number;
}

/** The scale the lens under the site shows the whole element at: across its slot and down, at most `LENS_FIT_MAX`; and `fit`, across alone. */
export function wholeScale(
  size: StageSize,
  mode: "overlay" | "split",
  split: SplitAxis,
  box: LargestBox,
): { whole: number; fit: number } {
  const r = { x: 0, y: 0, w: box.w, h: box.h };
  const axis = lensAxis(size, split, { base: r, branch: r }, { room: 0, span: box.w });
  const width = lensColumns(size, axis)[0]?.width ?? 0;
  const left = Math.max(
    LEAST_CROP,
    lensBandMost(size, lensRoomTop({ mode })) - LENS_HEAD - LENS_TAIL,
  );
  const height =
    axis === "stacked"
      ? Math.min(size.h * STACKED_CROP, (left - GAP) / 2)
      : Math.min(size.h * CROP_SHARE, left);
  const fit = Math.min(LENS_FIT_MAX, width / (box.w + LENS_PAD * 2));
  return { fit, whole: Math.min(fit, height / (box.h + LENS_PAD * 2)) };
}
