// Where the card of the open change stands over the site (panel/ChangeCard.tsx): as a tooltip of the frame round its place — under
// it, over it where the window has no room below, moved across to stay in the window. Pure, in the stage's px. Its own rule, not
// the tooltips' library: what a place that is scrolled away, or as tall as the window, comes to is this card's alone.
import type { Box } from "./show-place";

/** Kept between the card and the edges of the site's window. */
export const EDGE = 8;
/** Between the frame and the card under it; over it the frame has its number on its corner. */
export const BELOW_GAP = 6;
export const ABOVE_GAP = 14;

/**
 * `below`, `above` — of the frame; `inside` — neither has room: at the foot of what is seen of it; `top`, `bottom` — the edge of
 * the window the place was scrolled away past; `corner` — it has no place on the page.
 */
export type CardSide = "below" | "above" | "inside" | "top" | "bottom" | "corner";

/** `frame` — round the place, wherever it is scrolled to (null — none); `seen` — what of the site's window is on screen. */
export function cardAt(
  frame: Box | null,
  seen: Box,
  size: { width: number; height: number },
): { side: CardSide; left: number; top: number } {
  const first = { left: seen.left + EDGE, top: seen.top + EDGE };
  if (!frame) return { side: "corner", ...first };
  const foot = seen.top + seen.height;
  const last = {
    left: seen.left + seen.width - EDGE - size.width,
    top: foot - EDGE - size.height,
  };
  const [from, to] = [frame.top, frame.top + frame.height];
  const [below, above] = [to + BELOW_GAP, from - ABOVE_GAP - size.height];
  const [side, top]: [CardSide, number] =
    to <= seen.top
      ? ["top", first.top]
      : from >= foot
        ? ["bottom", last.top]
        : below <= last.top
          ? ["below", below]
          : above >= first.top
            ? ["above", above]
            : ["inside", Math.min(to, foot) - EDGE - size.height];
  return {
    side,
    left: Math.max(first.left, Math.min(frame.left, last.left)),
    top: Math.max(first.top, top),
  };
}
