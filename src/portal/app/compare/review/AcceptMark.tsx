// The item's mark as the way to accept it: people press the dashed circle to accept, so it does. A change the
// screen can show is looked at first — the first press selects its card (`shown`), the next one accepts; what no page
// shows (an API answer, the schema, a file) is accepted at once. An accepted one is taken back the same way; a comment or a
// question waits for the agent — its mark only selects, the card has its buttons.
// Nor does it ever accept what was not seen, nor a row of a block by itself: the mark selects, then goes to it where there is a
// way, else points at the card's main button (main-act.ts).
// The press carries what it decides (`decides`), so the second click of a double one, or a circle that came under the
// pointer, decides nothing (fresh-press.ts).
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ItemMark } from "@/components/work";
import { isCriticalTest } from "../../../../basetests/types.js";
import type { SayInput } from "../../../../review/types.js";
import { BASE_TESTS_WORDS } from "../../../../text/basetests-words.js";
import { MARK_PRESS } from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { goWay, mainActOf, takeAct } from "../main-act";
import { useCompare } from "../model";
import { askCritical } from "../panel/critical-ask";
import { layer } from "../scenarios/runs";
import { useSay } from "./ItemActions";
import { markSaid, markTestId, shapeOf } from "./marks";
import type { Mark } from "./state";
import { useUnseen } from "./unseen";

export function AcceptMark({
  id,
  label,
  mark,
  shown,
  selected,
  onSelect,
  accept = { type: "accept" },
}: {
  id: string;
  /** What it marks, for the accessible name. */
  label: string;
  mark: Mark;
  /** The screen can show the change: it is selected before it is accepted. */
  shown: boolean;
  selected: boolean;
  onSelect: () => void;
  /** The accept to write — a file's says whether its lines were opened. */
  accept?: Extract<SayInput, { type: "accept" | "unaccept" }>;
}) {
  const { state, actions } = useCompare();
  const { say, busy, can, accepts, held, error } = useSay();
  const accepted = mark.verdict === "accepted";
  const unseen = useUnseen(id) !== null;
  const blind = unseen && !accepted;
  const acts = can && (selected || !shown) && mark.verdict !== "remark" && !blind;
  const critical = state.entries.some((e) => e.uid === id && isCriticalTest(e));
  const off = busy || (!accepted && !accepts);
  const press = () => {
    if (blind && selected) {
      const act = mainActOf(state, id, layer.get().list ?? []);
      if (act.kind === "go") goWay(act.uid, act.way, actions);
      else actions.pointDecision("accept", id);
      return;
    }
    if (!acts) return onSelect();
    if (off) return;
    if (accepted) {
      // Accepted with its block, taken back with it.
      const act = mainActOf(state, id);
      if (act.kind === "accept-same") void takeAct(act, id, state, actions);
      else void say(id, { type: "unaccept" });
    } else if (critical) askCritical(id);
    // The next item only after the one the person stood on.
    else void say(id, accept, selected && accept.note === undefined);
  };
  const word = !acts
    ? blind && selected
      ? MARK_PRESS.unseen
      : MARK_PRESS.select
    : accepted
      ? MARK_PRESS.undo
      : critical
        ? BASE_TESTS_WORDS.acceptCritical
        : MARK_PRESS.accept;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ItemMark
          state={shapeOf(mark)}
          label={`${label}: ${markSaid(mark)}`}
          hint={acts && !accepted && !critical && !off}
          onClick={press}
          data-testid={markTestId(mark)}
          {...(acts ? decides(`${accepted ? "unaccept" : "accept"}:mark:${id}`) : {})}
        />
      </TooltipTrigger>
      <TooltipContent side="left">
        {error ?? (acts && !accepted ? held : undefined) ?? word}
      </TooltipContent>
    </Tooltip>
  );
}
