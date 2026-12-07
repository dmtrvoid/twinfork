// The one place that turns a review item into the workspace's tile.
// The table kind -> colour and glyph is `lookOf` (./kinds); `KindTile` only draws a look it is given. A screen that
// shows an item's kind — a row, a card, the composer's chip — asks here, so no screen keeps an adapter of its own.
// The older `Glyph` (panel/RowParts.tsx) draws the same table in the older 20 px tile: it goes with the screens that
// still use it.
import { KindTile, TASK_TILE } from "@/components/work/KindTile";
import type { EntryKind } from "../../../compare/list.js";
import { lookOf } from "./kinds";

export type ItemTileProps = (
  | {
      /** What the item is: an entry's kind, or a backend layer. */
      kind: EntryKind | "backend";
      task?: undefined;
    }
  | {
      /** A task of the review (the agent's or the person's): the pencil on the sunk level, no kind's colour. */
      task: true;
      kind?: undefined;
    }
) & {
  /**
   * Another sign on the kind's tile — «◐» (`ONE_VERSION_GLYPH`) for a step done in one version only. The colour stays
   * the kind's. Ignored for a task.
   */
  glyph?: string;
  /** The kind in words, when nothing beside the tile says it (see `KindTile`). */
  label?: string;
  className?: string;
};

export function ItemTile({ kind, task, glyph, label, className }: ItemTileProps) {
  const look = task ? TASK_TILE : { ...lookOf(kind), ...(glyph ? { glyph } : {}) };
  return <KindTile look={look} label={label} className={className} />;
}
