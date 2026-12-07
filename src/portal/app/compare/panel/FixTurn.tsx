// The fix round: the agent's turn is over and its fixes wait for the person.
// The line over the list says so in words — when, how many, what to do; the tag over the frames says it where the eyes
// are. Both live while a fix waits (`fixTurnOf`): the person's accept or new comment on the last one ends them. In the
// agent's colour — it is the agent's word that its turn is over. The line stands over the list of every tab, not of «Decide»
// only: after «Send back» the panel stays on the tab the person was on («All» by default), where a line of «Decide» was never
// seen (the landing, 2026-12-04); off «Decide» it has «Check the fix», which opens «Decide» on the first fix.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FIX_ROUND } from "../../../../text/review-words.js";
import { useCompare } from "../model";
import { clock, type ItemFilter, useFixTurn } from "../review/state";

/** «Agent finished round 2 · 19:41 — It answered 1 comment. Check the fix: …» over the list. */
export function FixTurnLine({
  filter,
  onFilter,
}: {
  filter: ItemFilter;
  onFilter: (f: ItemFilter) => void;
}) {
  const turn = useFixTurn();
  const { actions } = useCompare();
  if (!turn) return null;
  const first = turn.ids[0];
  return (
    <div
      data-testid="fix-turn"
      data-round={turn.round}
      className="mx-2.5 mt-2 shrink-0 rounded-md bg-agent-soft px-2.5 py-2 text-meta ring-1 ring-agent/40 ring-inset"
    >
      <div className="font-medium text-agent-ink">
        {FIX_ROUND.finished(turn.round, clock(turn.at))}
      </div>
      <div className="mt-0.5 text-foreground">{FIX_ROUND.check(turn.ids.length)}</div>
      {filter !== "unseen" && (
        <Button
          size="22"
          variant="soft"
          className="mt-1.5"
          data-testid="fix-turn-open"
          onClick={() => {
            onFilter("unseen");
            if (first) actions.select(first);
          }}
        >
          {FIX_ROUND.open(turn.ids.length)}
        </Button>
      )}
    </div>
  );
}

/**
 * «● Agent finished · round 2» over the frames: on the labels' line beside the branch's frame (side by side), in the toolbar
 * of a wide window (Overlay — no labels' line; a narrow toolbar keeps its room for the address).
 */
export function FixTurnTag({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  const turn = useFixTurn();
  if (!turn) return null;
  return (
    <span
      data-testid="fix-turn-tag"
      style={style}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-agent-soft px-2 py-0.5 text-meta font-medium text-agent-ink ring-1 ring-agent/40 ring-inset",
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-agent" />
      {FIX_ROUND.tag(turn.round)}
    </span>
  );
}
