// The kind's tile — 15 px, radius 4, the glyph on the kind's colour, the only filled thing in a row
// Which colour and glyph a kind has is not decided here: the caller passes the
// kind's look — `lookOf(kind)` of compare/kinds.ts has this shape — so the table of kinds stays in one place.
import { cn } from "@/lib/utils";

/** What the tile shows: the classes of its fill (`bg-kind-added`) and the glyph. `lookOf(kind)` fits it. */
export type TileLook = { dot: string; glyph: string };

/** A task's tile: a pencil on the sunk level with a hairline (ui.js `.g.task`) — no kind's colour. */
export const TASK_TILE: TileLook = {
  dot: "bg-sunk text-foreground ring-1 ring-border ring-inset",
  glyph: "✎",
};

export type KindTileProps = {
  look: TileLook;
  /** The kind in words, when nothing beside the tile says it; without it the tile is hidden from assistive tech. */
  label?: string;
  className?: string;
};

export function KindTile({ look, label, className }: KindTileProps) {
  const classes = cn(
    // the glyph's size is the tile's own: the one text-[…] the scale allows
    "inline-grid size-3.75 shrink-0 place-items-center rounded-sm font-sans text-[9.5px] leading-none font-semibold text-kind-glyph",
    look.dot,
    className,
  );
  return label ? (
    <span role="img" aria-label={label} data-slot="kind-tile" className={classes}>
      {look.glyph}
    </span>
  ) : (
    <span aria-hidden data-slot="kind-tile" className={classes}>
      {look.glyph}
    </span>
  );
}
