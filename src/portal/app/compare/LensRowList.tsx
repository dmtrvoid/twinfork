// The lens's rows —
// their own list (`ChangeList` had two forms under one name, and an open
// lens put two `child:<id>` in the page). The rows of the reworked element cut like the canvas: the number, the tile,
// what base had | what the branch has (`columns`), or «was → now» on one line in the narrow sheet (`inline`); J / K
// stand on a row (lit), a long list scrolls inside its box. Each row's mark stands in the slot the card's list has too
// (`MarkSlot`); a click on the mark is the mark's, it does not pick the row.
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ItemMark, VersionTag } from "@/components/work";
import { cn } from "@/lib/utils";
import type { ElementEntry } from "../../../compare/list.js";
import { LENS_WORDS } from "../../../text/lens-words.js";
import { MARK_WORD } from "../../../text/review-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../text/unavailable-words.js";
import { MarkSlot } from "./ChangeList";
import { ItemTile } from "./ItemTile";
import { LookText } from "./LookText";
import { commentAtRow, type LensRow, markAtRow, rowAccepted, rowActs } from "./lens-rows";
import { useCanAccept, useCanDecide, useCompare } from "./model";
import { ActionError } from "./review/ItemActions";
import { isAbout, lineOf, useRefusalNow } from "./review/refusal";
import { useReviewView } from "./review/state";

export interface LensRowListProps {
  rows: readonly LensRow[];
  /** columns — base | branch, the band; inline — «was → now», the narrow sheet. */
  layout: "columns" | "inline";
  /** The row J / K stand on. */
  selected: string | null;
  onSelect(id: string): void;
  /** The mark at the right of a row; none — the slot stays empty. */
  mark?: (row: LensRow) => ReactNode;
  /** What the selected row (`n` — its number) opens under itself: the API row's way, the row's buttons. */
  detail?: (row: LensRow, n: number) => ReactNode;
  className?: string;
}

/**
 * A lens row cut like the canvas: the base half (number, tile, what base had) and the branch half (what the branch
 * has, then the mark's slot) — two equal halves with the canvas's gap, so each sits under its crop.
 */
const HALVES = "grid grid-cols-2 gap-1.5";
const NUMBER = "w-4 shrink-0 text-right text-caption text-muted-foreground tabular-nums";

const Words = ({ side, text }: { side: "base" | "branch"; text: string }) => (
  <span
    data-side={side}
    className={cn("min-w-0 flex-1 truncate", !text && "text-muted-foreground")}
    title={text || undefined}
  >
    {text ? <LookText text={text} /> : LENS_WORDS.none}
  </span>
);

/**
 * The menu holds the focus while it is open: the composer a «Comment» opens takes it only once the menu has closed, else
 * the words typed next go to the page's keys (J, K, A…), not to the comment.
 */
const afterMenu = (f: () => void) => setTimeout(f, 0);

/**
 * «The element whole, a change alone in «⋯»».
 * The element in the lens is decided whole — its own Accept / Comment /
 * Question under the rows (`ItemActions`, A and C). A row has its circle — a press accepts its change alone, again takes that back —
 * and a menu «⋯»: accept only this change (or undo that), comment or ask on this change — the composer's chip is the
 * row. A change inside is a mark on the element's item (`part`); the API row is its data item's own. A refusal is said
 * under the row it came from (`refusal`).
 */
export function useRowReview(entry: ElementEntry | undefined, rows: readonly LensRow[]) {
  const { actions } = useCompare();
  const view = useReviewView();
  const can = useCanDecide();
  const accepts = useCanAccept();
  const refusal = useRefusalNow();
  // A difference of an edit is decided with the edit: its changes have no marks of their own.
  if (!entry || !view || view.edits?.of.has(entry.uid))
    return { mark: undefined, refusal: undefined };
  const mark = (r: LensRow) => {
    const at = rowActs(entry, rows, r);
    if (!at) return null;
    const on = rowAccepted(view, entry, r);
    const words = r.change?.label ?? r.after;
    return (
      <span className="flex items-center gap-0.5">
        {/* The circle accepts the change alone, as an item's circle does — it is in the crops already. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <ItemMark
              state={on ? "accepted" : "unseen"}
              label={`${words}: ${on ? LENS_WORDS.acceptedAlone : MARK_WORD.unseen}`}
              hint={can && !on && accepts}
              onClick={
                can && (on || accepts) ? () => void markAtRow(at, view, actions, on) : undefined
              }
              data-testid={on ? `row-accepted:${r.id}` : `row-mark:${r.id}`}
            />
          </TooltipTrigger>
          <TooltipContent side="left">
            {!can
              ? on
                ? LENS_WORDS.acceptedAlone
                : MARK_WORD.unseen
              : on
                ? LENS_WORDS.undoOnly
                : accepts
                  ? LENS_WORDS.acceptOnly
                  : PAUSED_ACCEPT_HINT}
          </TooltipContent>
        </Tooltip>
        {can && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="22"
                data-testid={`row-more:${r.id}`}
                aria-label={LENS_WORDS.rowMore(words)}
              >
                ⋯
              </Button>
            </DropdownMenuTrigger>
            {/* The composer a comment opens keeps the focus: the menu does not hand it back to «⋯». */}
            <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
              <DropdownMenuItem
                disabled={!on && !accepts}
                title={!on && !accepts ? PAUSED_ACCEPT_HINT : undefined}
                onSelect={() => void markAtRow(at, view, actions, on)}
              >
                {on ? LENS_WORDS.undoOnly : LENS_WORDS.acceptOnly}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => afterMenu(() => commentAtRow(at, actions))}>
                {LENS_WORDS.commentOn}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => afterMenu(() => commentAtRow(at, actions, true))}>
                {LENS_WORDS.askOn}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </span>
    );
  };
  const refused = (r: LensRow) =>
    isAbout(refusal, lineOf("row", r.id)) ? (
      <div className="px-2 pb-1.5 pl-12">
        <ActionError error={refusal.text} />
      </div>
    ) : null;
  return { mark, refusal: refused };
}

export function LensRowList({
  rows,
  layout,
  selected,
  onSelect,
  mark,
  detail,
  className,
}: LensRowListProps) {
  const box = useRef<HTMLUListElement>(null);
  // J / K bring the row they stand on into view: the list scrolls inside the band.
  useEffect(() => {
    if (!selected) return;
    const row = box.current?.querySelector(`[data-row="${CSS.escape(selected)}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  if (!rows.length) return null;
  const columns = layout === "columns";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {columns && (
        <div className={cn(HALVES, "shrink-0 pb-0.5 text-meta text-muted-foreground")}>
          <span className="flex gap-2 px-2">
            <span className={NUMBER} />
            <span className="w-3.75 shrink-0" />
            <VersionTag side="base" />
          </span>
          <span className="flex gap-2 px-2">
            <span className="flex-1">
              <VersionTag side="branch" />
            </span>
            <span className="font-mono text-caption">{LENS_WORDS.keys}</span>
          </span>
        </div>
      )}
      <ul
        ref={box}
        aria-label={LENS_WORDS.list}
        className="m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto overscroll-contain p-0"
        data-lens-rows
      >
        {rows.map((r, n) => {
          const on = r.id === selected;
          const num = <span className={NUMBER}>{n + 1}</span>;
          // A click on the mark is the mark's own: it does not pick the row.
          const slot = (
            // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the mark's click from picking the row
            // biome-ignore lint/a11y/useKeyWithClickEvents: the mark is a button of its own
            <span className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
              <MarkSlot>{mark?.(r)}</MarkSlot>
            </span>
          );
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: J / K are the list's keys (keys.ts), the click is the mouse's way
            <li
              key={r.id}
              aria-current={on ? "true" : undefined}
              data-selected={on}
              data-row={r.id}
              data-testid={`lens-row:${r.id}`}
              onClick={() => onSelect(r.id)}
              className={cn("cursor-default rounded-lg text-ui", on && "bg-sunk shadow-vkerb")}
            >
              {columns ? (
                <div className={cn(HALVES, "min-h-7.5 items-center")}>
                  <span className="flex min-w-0 items-center gap-2 px-2">
                    {num}
                    <ItemTile kind={r.kind} />
                    <Words side="base" text={r.before} />
                  </span>
                  <span className="flex min-w-0 items-center gap-2 px-2">
                    <Words side="branch" text={r.after} />
                    {slot}
                  </span>
                </div>
              ) : (
                <div className="flex min-h-7.5 items-start gap-2 px-2 py-1.5">
                  {num}
                  <ItemTile kind={r.kind} />
                  <span className="min-w-0 flex-1">
                    {r.before && r.after ? (
                      <>
                        <s className="text-muted-foreground">
                          <LookText text={r.before} />
                        </s>{" "}
                        → <LookText text={r.after} />
                      </>
                    ) : (
                      <LookText text={r.after || r.before} />
                    )}
                  </span>
                  {slot}
                </div>
              )}
              {on && (
                // What the row opens is its own — a click there (the row's «✓ Accept» going on to the next row)
                // does not pick the row again.
                // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the detail's clicks from picking the row
                // biome-ignore lint/a11y/useKeyWithClickEvents: the buttons inside are buttons of their own
                <div onClick={(e) => e.stopPropagation()}>{detail?.(r, n + 1)}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
