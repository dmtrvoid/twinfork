// «↺ Start over…» at the end of the head's count line: the review from its beginning (review/Decisions.tsx `StartOverBody`
// asks first). Quiet — a ghost button in the count's ink; it is there only while the review has a word of the person's to
// take back or something their clicks left («Earlier states»), and off where nothing can be decided (an older
// commit, neither version answering). The head's long count only: the collapsed bar and the narrow window's bar have no room.
import { RotateCcw } from "lucide-react";
import { hasWords } from "../../../../review/start-over.js";
import { START_OVER } from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { canDecide, useCompare } from "../model";

export function StartOverButton() {
  const { state, actions } = useCompare();
  if (!state.review) return null;
  if (!hasWords(state.review.review) && !state.entries.some((e) => e.left)) return null;
  return (
    <button
      type="button"
      data-testid="start-over"
      title={START_OVER.hint}
      disabled={!canDecide(state)}
      {...decides("start-over")}
      onClick={() => actions.setSheet({ kind: "start-over" })}
      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 text-meta whitespace-nowrap text-muted-foreground hover:bg-sunk hover:text-foreground focus-visible:text-foreground disabled:pointer-events-none disabled:opacity-50"
    >
      <RotateCcw className="size-3" aria-hidden />
      {START_OVER.button}
    </button>
  );
}
