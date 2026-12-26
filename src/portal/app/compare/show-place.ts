// Where things stand while the window is out round a place (ShowGlass.tsx): the clear part of each version, on its way from the
// whole page to the place, the mark of the press at it, and the line. Pure, in the window's px.
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The clear part reaches this far past the element, and its corners are this round. */
export const HOLE_PAD = 4;
export const HOLE_ROUND = 12;
/** The mark of a press: its disc, and how far its halo goes past it. */
export const MARK_R = 22;
const MARK_HALO = 9;
/** A place no smaller has room for the mark beside its words; waiting at a smaller one, the mark laps this far over its edge. */
const ROOMY = { width: 176, height: 64 };
const MARK_LAP = 1;
/** The line stands this far off the foot of the sites, and off a place it would cover. */
const LINE_FOOT = 32;
const GAP = 12;

const right = (b: Box) => b.left + b.width;
const bottom = (b: Box) => b.top + b.height;

/** `p` of the way from `a` to `b`. */
export const between = (a: Box, b: Box, p: number): Box => ({
  left: a.left + (b.left - a.left) * p,
  top: a.top + (b.top - a.top) * p,
  width: a.width + (b.width - a.width) * p,
  height: a.height + (b.height - a.height) * p,
});

/** What of `a` is in `b`; null — nothing. */
export function within(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const width = Math.min(right(a), right(b)) - left;
  const height = Math.min(bottom(a), bottom(b)) - top;
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

/**
 * The clear part of a version: the element's box in its frame (`frame` — the frame's corner on screen, `k` — its scale) with a
 * little air, no further than the version is seen (`cell`). Null — none of it is on screen.
 */
export function holeOf(
  rect: { x: number; y: number; w: number; h: number },
  frame: { left: number; top: number },
  k: number,
  cell: Box,
): Box | null {
  const at = {
    left: frame.left + rect.x * k,
    top: frame.top + rect.y * k,
    width: rect.w * k,
    height: rect.h * k,
  };
  // Nothing of the element itself in sight: its air alone is no place.
  return (
    within(at, cell) &&
    within(
      {
        left: at.left - HOLE_PAD,
        top: at.top - HOLE_PAD,
        width: at.width + HOLE_PAD * 2,
        height: at.height + HOLE_PAD * 2,
      },
      cell,
    )
  );
}

/** A box as a subpath of `clip-path`, its corners rounded by `r`. */
export function pathOf(b: Box, r = 0): string {
  const q = Math.max(0, Math.min(r, b.width / 2, b.height / 2));
  const [l, t, x, y] = [b.left, b.top, right(b), bottom(b)].map((v) => Math.round(v * 100) / 100);
  if (!q) return `M${l} ${t}H${x}V${y}H${l}Z`;
  const arc = (dx: number, dy: number) => `a${q} ${q} 0 0 1 ${dx} ${dy}`;
  return `M${(l ?? 0) + q} ${t}H${(x ?? 0) - q}${arc(q, q)}V${(y ?? 0) - q}${arc(-q, q)}H${(l ?? 0) + q}${arc(-q, -q)}V${(t ?? 0) + q}${arc(q, -q)}Z`;
}

/**
 * Where the mark waits until it presses at `point`: there, or — the place is a small button, its words would be under the mark —
 * at its lower edge, at the upper one when there is no room below. It is the one bright thing of the window: the eye comes to it.
 */
export function markAt(
  place: Box,
  point: { x: number; y: number },
  cell: Box,
): { x: number; y: number } {
  if (place.width >= ROOMY.width && place.height >= ROOMY.height) return point;
  const lap = HOLE_PAD + MARK_LAP;
  const under = bottom(place) - lap + MARK_R;
  const over = place.top + lap - MARK_R;
  if (under + MARK_R + MARK_HALO <= bottom(cell)) return { x: point.x, y: under };
  return over - MARK_R - MARK_HALO >= cell.top ? { x: point.x, y: over } : point;
}

/** All the mark covers, its halo too. */
export const markBox = (at: { x: number; y: number }): Box => ({
  left: at.x - MARK_R - MARK_HALO,
  top: at.y - MARK_R - MARK_HALO,
  width: (MARK_R + MARK_HALO) * 2,
  height: (MARK_R + MARK_HALO) * 2,
});

/**
 * The line's corner: at the foot of the sites (`cells`), in the middle; what it would cover there — a place, a mark — it stands
 * over. No height of the sites is free — at the foot.
 */
export function lineAt(
  cells: readonly Box[],
  taken: readonly Box[],
  size: { width: number; height: number },
): { left: number; top: number } {
  if (!cells.length) return { left: 0, top: 0 };
  const from = Math.min(...cells.map((c) => c.left));
  const left = (from + Math.max(...cells.map(right)) - size.width) / 2;
  const foot = Math.max(...cells.map(bottom)) - LINE_FOOT - size.height;
  let top = foot;
  // Each turn goes over the highest thing in the way: no more turns than things.
  for (let i = 0; i <= taken.length; i++) {
    const hit = taken.filter((b) => within({ left, top, ...size }, b));
    if (!hit.length) return { left, top };
    top = Math.min(...hit.map((b) => b.top)) - GAP - size.height;
    if (top < Math.min(...cells.map((c) => c.top))) break;
  }
  return { left, top: foot };
}
