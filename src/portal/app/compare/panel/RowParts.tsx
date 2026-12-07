// The parts every card of the review panel shares: the card — a pane-coloured block,
// 8 px corners, lifted by its edge; selected,
// ringed in the colour of the version on screen; accepted, dimmed — and its head: the number, the kind's tile
// (`ItemTile`), the title and its quiet lines as one button that selects, the review's mark at the right (it selects
// too: the card holds the thread). Their own file: `ItemCard`, `OffPage` and `TaskRow` all
// draw them, and a row that imported them from a card it belongs to would be a cycle of files. Where a card is drawn —
// `CardMode`.
import { type ComponentProps, type ReactNode, useId } from "react";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { SIDE_RING_SOFT } from "@/components/work/version";
import { cn } from "@/lib/utils";
import type { TaskView } from "../../../../compare/tasks.js";
import { taskText } from "../../../../review/thread.js";
import type { ReviewItem } from "../../../../review/types.js";
import { press } from "../key-hint";
import { useCompare } from "../model";
import { useHintAt } from "../review/KeyHint";
import { POINTED } from "../review/pointed";

/**
 * Where a card is drawn: `inline` — in the list of the column (P1, and P2 on a narrow window),
 * the selected card opens in place; `list` — in the list of the bottom panel ≥ 768, the selected card opens beside it;
 * `aside` — that copy beside the list, with its own testids. What acts (the buttons, the thread, a stopped route) is in
 * one copy: in the card that opens (`opens`), else only while the card is not selected.
 */
export type CardMode = "inline" | "list" | "aside";

/** The card opens the selected item here: its buttons and detail. */
export const opens = (mode: CardMode): boolean => mode !== "list";

/** A task's words: as the review keeps them (its remark of round 0), else as imported. */
export const taskWords = (t: TaskView, item: ReviewItem | undefined): string =>
  item ? taskText(item) : t.task.detail;

/** The card: radius 8, padding 7 / 8, lifted by its edge (the files' cards under «Off the page» too). */
export const CARD = "rounded-lg bg-pane px-2 py-1.75 shadow-edge";

/** A card of the list as an `li`; `.card.sel`, `.card.done`. */
export function Card({
  selected,
  done,
  className,
  children,
  ...rest
}: { selected?: boolean; done?: boolean } & ComponentProps<"li">) {
  const { state } = useCompare();
  return (
    <li
      data-selected={selected ? "" : undefined}
      data-done={done ? "" : undefined}
      className={cn(
        "list-none",
        CARD,
        selected && cn(SIDE_RING_SOFT[state.top], "shadow-pick"),
        done && "opacity-62",
        className,
      )}
      {...rest}
    >
      {children}
    </li>
  );
}

/** The item's number, quiet, 10 wide. */
export function Num({ n }: { n?: ReactNode }) {
  return (
    <span className="w-2.5 shrink-0 text-right text-caption leading-4 font-medium text-muted-foreground tabular-nums">
      {n}
    </span>
  );
}

/** The level inside a card: a task's changes on the sunk background, the card's foot. */
export const SUB =
  "-mx-2 mt-1.5 -mb-1.75 flex flex-col gap-1.5 rounded-b-lg border-t bg-sunk px-2 pt-1.5 pb-1.75";

/**
 * A card's head: `n` (none — no column; undefined is a blank column for the rows under a task),
 * the tile, the title (text-item, 500) and the lines under it — all one button that selects; the mark beside it.
 */
export function CardHead({
  n,
  tile,
  title,
  lines,
  mark,
  current,
  muted,
  onSelect,
  testId,
}: {
  n?: ReactNode;
  tile?: ReactNode;
  title: ReactNode;
  /** The quiet lines under the title: what it is, the agent's word, notes. */
  lines?: ReactNode;
  mark?: ReactNode;
  current?: boolean;
  /** The title in quiet ink: accepted, gone, not on screen. */
  muted?: boolean;
  onSelect: () => void;
  testId?: string;
}) {
  const anchor = useId();
  const { ref, hint, held } = useHintAt<HTMLDivElement>(anchor, n);
  return (
    <div
      ref={ref}
      data-hint-anchor={anchor}
      className={cn("flex items-start gap-1.75 rounded-sm", held && POINTED)}
    >
      <button
        type="button"
        aria-current={current || undefined}
        data-testid={testId}
        onClick={(e) => {
          // A click on another item (not Enter) counts toward the hint «J / K» and may be the one it stops (key-hint.ts).
          if (current) onSelect();
          else press("row", anchor, onSelect, e.detail > 0);
        }}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-start gap-1.75 rounded-sm text-left",
          FOCUS_OUTLINE,
        )}
      >
        {n !== undefined && <Num n={n} />}
        {tile && <span className="mt-px flex shrink-0">{tile}</span>}
        <span className="min-w-0 flex-1">
          <span
            data-row-title
            className={cn("block text-item font-medium", muted && "text-muted-foreground")}
          >
            {title}
          </span>
          {lines}
        </span>
      </button>
      {mark && <span className="mt-0.5 flex shrink-0">{mark}</span>}
      {hint}
    </div>
  );
}

/** The quiet line under a title. */
export function Line({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("mt-px block text-meta text-muted-foreground", className)}>{children}</span>
  );
}
