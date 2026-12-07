// A review in the sidebar the state's icon, the commit's subject (12 / 500), under it
// the branch in mono and the state's word at the right. A click opens the review — the comparison when it is up, its
// status in the canvas when it is not; there is no button on the row but «Start» of a stopped review, under the
// pointer, on the selected row and at focus. The rest (where it came from, base → branch, the marks) is a card
// beside the row. Nothing here is wider than the column: the texts are cut, the right word keeps its place.

import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { StateIcon } from "@/components/work";
import { cn } from "@/lib/utils";
import { SIDEBAR } from "../../../text/shell-words.js";
import type { BranchInfo } from "../../../types.js";
import { BranchMarks } from "../branches/BranchMarks";
import type { StartReview } from "../branches/start";
import { ActionError, pairScope } from "./action-errors";
import { short, sourceLabel, startedLabel } from "./format";
import type { ReviewRow as Row, WordTone } from "./review-rows";

const WORD_INK: Record<WordTone, string> = {
  normal: "text-muted-foreground",
  quiet: "text-muted-foreground",
  danger: "text-danger",
};

type Props = {
  row: Row;
  /** The repository's folder: the card names the review's source relative to it. */
  root: string;
  /** The branch's entry in the branch list: its marks in the card (a review without a branch has none). */
  branch?: BranchInfo;
  selected: boolean;
  /** The narrow window's page: no pointer, so no «Start» to appear under it. */
  narrow: boolean;
  start: StartReview;
  onOpen: (row: Row) => void;
};

export function ReviewRow({ row, root, branch, selected, narrow, start, onOpen }: Props) {
  const p = row.pair;
  const stopped = row.state === "stopped";
  const canStart = stopped && !narrow;
  const busy = start.busy === p.branch;
  return (
    <div
      data-testid={`review:${row.branch}`}
      data-branch={row.branch}
      data-state={row.state}
      data-selected={selected ? "" : undefined}
    >
      <HoverCard>
        <HoverCardTrigger asChild>
          <div
            data-selected={selected ? "" : undefined}
            className={cn(
              "group/row relative rounded-md",
              selected ? "bg-pane shadow-edge" : "hover:bg-pane/60 focus-within:bg-pane/60",
            )}
          >
            <button
              type="button"
              aria-current={selected || undefined}
              onClick={() => onOpen(row)}
              className="flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.25 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-solid focus-visible:outline-ring"
            >
              <span className="mt-px shrink-0">
                <StateIcon state={row.state} accepted={row.accepted} />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-ui font-medium",
                    stopped && !selected && "text-muted-foreground",
                  )}
                >
                  {row.subject}
                </span>
                <span className="mt-px flex items-baseline gap-2 text-caption text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate font-mono">{row.branch}</span>
                  <span
                    data-testid="review-word"
                    className={cn(
                      "max-w-3/5 shrink-0 truncate tabular-nums",
                      WORD_INK[row.tone],
                      canStart &&
                        "group-hover/row:invisible group-focus-within/row:invisible group-data-[selected]/row:invisible",
                    )}
                  >
                    {row.word}
                  </span>
                </span>
                {row.note && <span className="block truncate text-caption">{row.note}</span>}
                {row.follow && (
                  <span
                    data-follow={p.follow?.tip}
                    className="block truncate text-caption text-danger"
                  >
                    {row.follow}
                  </span>
                )}
              </span>
            </button>
            {canStart && (
              <Button
                variant="soft"
                size="22"
                disabled={busy}
                onClick={() => void start.restart(row.hash, row.branch)}
                className="absolute right-1.5 bottom-1 h-4.75 bg-pane px-1.75 text-meta opacity-0 shadow-edge ring-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 group-data-[selected]/row:opacity-100"
              >
                {SIDEBAR.start}
              </Button>
            )}
          </div>
        </HoverCardTrigger>
        <HoverCardContent data-testid="hover-card">
          <div className="font-mono text-ui font-medium">{row.branch}</div>
          <div className="mt-0.5 text-ui">{row.subject}</div>
          <div className="mt-1 break-all font-mono text-caption text-muted-foreground">
            {sourceLabel(p, root)}
            <br />
            base {short(p.sides.base.sha)} → branch {short(p.sides.branch.sha)} · {startedLabel(p)}
          </div>
          {branch && <BranchMarks branch={branch} root={root} className="mt-2" />}
        </HoverCardContent>
      </HoverCard>
      <ActionError scope={pairScope(row.hash)} dense className="mx-px mt-0.5 mb-1" />
    </div>
  );
}
