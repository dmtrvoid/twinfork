// The look of a data item's tree, shared by the plain tree (`DataItem.tsx`) and the
// group of rows (`DataRows.tsx`): its tags, its note under rows, its row of the cause.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ValuePair } from "../../../../data/types.js";
import { TREE } from "../../../../text/data-words.js";
import { lookOf } from "../kinds";

export const DATA = lookOf("data");
export const TAG = "rounded-full px-1.5 text-caption leading-4 font-medium whitespace-nowrap";
/** The tag of what follows from the cause: a dashed edge in the data colour, like its mark on the page. */
export const FOLLOWS_TAG = "border border-dashed border-kind-data text-kind-data-ink";
/** A line of words under rows of the tree: from the label's column to the end. */
export const NOTE = "col-[2/-1] m-0 text-meta text-muted-foreground";
/** A row's label and numbers: the numbers on the right, wrapped under the label whole when they do not fit. */
export const ROW = "flex min-w-0 flex-wrap items-baseline gap-x-2";

/** The row of the cause: the dot, its label with the tag «cause» (none for noise), its numbers base → branch. */
export function CauseRow({
  label,
  value,
  tagged = true,
  row,
}: {
  label: ReactNode;
  value?: ValuePair | null;
  tagged?: boolean;
  /** The row of a list it is the cause in (a group of rows). */
  row?: string;
}) {
  return (
    <div data-cause data-row={row} className="col-span-full grid grid-cols-subgrid items-baseline">
      <span aria-hidden className={cn("size-2 self-center rounded-full", DATA.dot)} />
      <span className={cn(ROW, "col-span-2")}>
        <span className="max-w-full font-medium">
          {label}
          {tagged && (
            <>
              {" "}
              <span className={cn(TAG, "bg-kind-data-ink text-background")}>{TREE.cause}</span>
            </>
          )}
        </span>
        {value && (
          <span className="ml-auto text-right">
            <s className="text-muted-foreground">{value.base}</s>
            {" → "}
            {value.branch}
          </span>
        )}
      </span>
    </div>
  );
}
