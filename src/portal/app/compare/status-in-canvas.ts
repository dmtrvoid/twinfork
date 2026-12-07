// When the canvas shows the review's status instead of the site (the words and
// the screen are Unavailable.tsx). A pure reading of the compare state, tested in status-in-canvas.test.ts.
import { SIDES } from "../../../types.js";
import type { CompareState } from "./model";

/**
 * A review that is not
 * up — not up since the screen opened, or stopped under it — shows its status in the canvas instead of the
 * site; the line «behind» stays over it, and the list, if the screen had one, beside it. A restart keeps the
 * old frames, dimmed; a removed review keeps its banner.
 */
export const statusInCanvas = (
  state: Pick<CompareState, "status" | "removed" | "unavailable">,
): boolean =>
  state.status === "not-ready" ||
  (state.status === "ready" &&
    !state.removed &&
    SIDES.every((side) => state.unavailable[side]?.why === "stopped"));
