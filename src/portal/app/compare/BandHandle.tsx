// The top edge of a band over the canvas as a handle: drag it, ↑ ↓, or a double click for the band's own height. One for
// the lens's band and for the test window: the band is measured up from the
// stage's bottom edge, the owner keeps the number.
import type { PointerEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { LENS_WORDS } from "../../../text/lens-words.js";
import { OVER_FRAMES } from "./geometry";

const BAND_STEP = 40;

export function BandHandle({
  stage,
  height,
  onSet,
  testId = "lens-resize",
}: {
  /** The element the band stands in: its bottom is where the band's height is measured from. */
  stage: HTMLElement | null | undefined;
  /** The band's height now, px (the keys step from it). */
  height: number;
  /** The height the hand asks for, px; null — the band's own (a double click). The owner keeps it between its limits. */
  onSet: (height: number | null) => void;
  testId?: string;
}) {
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.buttons !== 1 || !stage) return;
    onSet(Math.round(stage.getBoundingClientRect().bottom - e.clientY));
  };
  const key = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const by = e.key === "ArrowUp" ? BAND_STEP : e.key === "ArrowDown" ? -BAND_STEP : 0;
    if (!by) return;
    e.preventDefault();
    onSet(height + by);
  };
  return (
    <button
      type="button"
      aria-label={LENS_WORDS.resize}
      title={LENS_WORDS.resize}
      data-testid={testId}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={drag}
      onDoubleClick={() => onSet(null)}
      onKeyDown={key}
      className="absolute inset-x-0 top-0 grid h-3 cursor-ns-resize place-items-center rounded-t-dialog"
      style={{ zIndex: OVER_FRAMES }}
    >
      <span aria-hidden className="h-1 w-10 rounded-full bg-border" />
    </button>
  );
}
