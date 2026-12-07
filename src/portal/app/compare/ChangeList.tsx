// A reworked element's changes inside, in the selected card of the panel: a row per change — its kind's tile and its words — and, at the right of each, the slot of the change's own
// mark (`MarkSlot`). The lens lists the same changes its own way (`LensRowList.tsx`) and puts its marks in the same slot.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { DiffItem } from "../../../compare/types.js";
import { ItemTile } from "./ItemTile";

/** The slot at the right of a change's row: its own mark; empty — none. */
export const MarkSlot = ({ children }: { children?: ReactNode }) => (
  <span data-change-mark className="flex shrink-0">
    {children}
  </span>
);

export function ChangeList({
  changes,
  mark,
  className,
}: {
  changes: readonly DiffItem[];
  /** What stands in a row's slot at the right: the change's mark; none — the slot stays empty. */
  mark?: (change: DiffItem) => ReactNode;
  className?: string;
}) {
  if (!changes.length) return null;
  return (
    <ul className={cn("m-0 flex list-none flex-col gap-1 p-0", className)} data-children>
      {changes.map((c) => (
        <li key={c.id} data-testid={`child:${c.id}`} className="flex items-center gap-1.75 text-ui">
          <ItemTile kind={c.kind} />
          <span className="min-w-0 flex-1">{c.label}</span>
          <MarkSlot>{mark?.(c)}</MarkSlot>
        </li>
      ))}
    </ul>
  );
}
