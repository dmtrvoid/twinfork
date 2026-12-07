// The lens's dimension lines, whole («layout by dimension lines»; drawn by the rules of
// drafting): which of the lens's numbered rows are a change of
// size or place and what they say, the element's own dimensions when the item is itself resized or shifted, the line the
// crops keep for them, and where each crop draws them — each the drawing of its own version. `Lens.tsx` only draws what this says. Pure.
import { type Dimension, dimensionsOf } from "../../../compare/dimensions.js";
import type { GroupLensView } from "../../../compare/group-lens.js";
import type { Rect } from "../../../compare/protocol.js";
import type { Side } from "../../../types.js";
import {
  cornerBadge,
  DIM_ROOM,
  type DimKid,
  type DimPlan,
  placeDimensions,
  ringBox,
} from "./dimension-place";
import { type Box, type LensTarget, lensKidBox } from "./geometry";
import type { LensRow } from "./lens-rows";
import type { CompareState } from "./model";

/** A numbered change as a crop draws it: its row's id and number, its box in the crop, whether its row is picked. */
export interface CropChange {
  id: string;
  n: number;
  box: Box;
  on: boolean;
}

export interface LensDims {
  /** Screen px the crops keep over and under the element (`CropScale.room`): only while there is something to draw. */
  room: number;
  /**
   * Screen px the crops keep left and right of the element (`CropScale.side`): only while the element's own height or top
   * changed — that line stands beside it (otherwise a banner across the crop loses its «84 → 148»).
   */
  side: number;
  /**
   * A crop's lines for its numbered changes (`changes`), placed as `t` places the element `r`; none — nothing. Each crop is
   * the drawing of its own version: base's crop writes base's numbers, the branch's the branch's.
   */
  plan(
    side: Side,
    changes: readonly CropChange[],
    t: Pick<LensTarget, "slot" | "zoom" | "scroll" | "scrollX" | "room" | "span" | "side">,
    r: Rect,
    /** The picked row, if any: then only its lines — in a version that has not its change, none. */
    picked?: string | null,
  ): DimPlan | undefined;
}

/**
 * The lens's dimensions. `numbered` — the ids its crops number; `rows` — an element's rows; `group` — a group's exemplar
 * (its rows are the pattern's lines, `line:<k>`). A row is a change of size or place when an element's change says a size
 * or a place, or a pattern's line is «↔»; its dimensions come from where the part stands in its element in each version
 * (`lensKids`). An item that is itself resized or shifted: the element's own (`lensSelf`), measured from its holder.
 */
export function lensDims(
  state: Pick<CompareState, "lensKids" | "lensSelf">,
  numbered: readonly string[],
  rows: readonly LensRow[],
  group: GroupLensView | null,
): LensDims {
  const parts = new Map<string, Dimension[]>();
  numbered.forEach((id, k) => {
    const sized = group
      ? group.lines[k]?.sign === "↔"
      : rows
          .find((r) => r.id === id)
          ?.change?.changes.some((f) => f.field === "size" || f.field === "place");
    const [was, now] = [state.lensKids.base[id], state.lensKids.branch[id]];
    if (!sized || !was || !now) return;
    const dims = dimensionsOf(was, now);
    if (dims.length) parts.set(id, dims);
  });
  const self = state.lensSelf;
  const own = self ? dimensionsOf(self.was, self.now, self.origin) : [];
  return {
    room: parts.size || own.length ? DIM_ROOM : 0,
    side: own.some((d) => d.of === "h" || d.of === "y") ? DIM_ROOM : 0,
    plan(side, changes, t, r, row = null) {
      // A row picked: only its change's lines (none, when it is not a change of size or place, or this version has it not).
      const picked = !!row || changes.some((c) => c.on);
      // A part's place is measured from its element's corner (as a drawing places a part from its base).
      const el = lensKidBox(t, r, { x: 0, y: 0, w: r.w, h: r.h });
      const kids: DimKid[] = changes.flatMap((c) => {
        const dims = picked && !c.on ? undefined : parts.get(c.id);
        return dims ? [{ n: c.n, on: c.on, now: c.box, origin: el, dims }] : [];
      });
      // The element itself (no row, no number), unless a row is picked — its place from its holder's corner. `lensSelf` is
      // from the branch element's corner; base's element stands from its own (where the holder's corner is to it).
      if (self && own.length && !picked) {
        const [box, corner] =
          side === "branch"
            ? [self.now, self.origin]
            : [
                { x: 0, y: 0, w: self.was.w, h: self.was.h },
                { x: self.origin.x - self.was.x, y: self.origin.y - self.was.y },
              ];
        kids.unshift({
          n: 0,
          on: false,
          now: lensKidBox(t, r, box),
          origin: lensKidBox(t, r, { ...corner, w: 0, h: 0 }),
          dims: own,
        });
      }
      if (!kids.length) return undefined;
      // A change is drawn ringed round its box (`Crop`): the ring and its corner number are what nothing may touch.
      return placeDimensions(
        kids,
        t.slot,
        {
          boxes: changes.map((c) => ringBox(c.box)),
          badges: new Map(changes.map((c) => [c.n, cornerBadge(c.box)])),
        },
        side === "base" ? "was" : "now",
      );
    },
  };
}
