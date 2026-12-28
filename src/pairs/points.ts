// The pair's list of database points (`Pair.points`). The copies
// themselves are src/db/points.ts's; here only what the pair remembers of them.
import type { DbPoint, Pair, Side } from "../types.js";

/** Version `side` now holds a copy of `point`, made at its commit `sha`. */
export function notePoint(
  pair: Pair,
  side: Side,
  point: Pick<DbPoint, "id" | "name" | "auto" | "guest">,
  sha: string,
  at = Date.now(),
) {
  pair.points ??= [];
  let kept = pair.points.find((p) => p.id === point.id);
  if (!kept) {
    kept = { ...point, sides: {} };
    pair.points.push(kept);
  }
  kept.name = point.name;
  kept.sides[side] = { at, sha };
}
