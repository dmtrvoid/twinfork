// «Withdraw» of a comment on the whole branch or on a change of it: one button for the end card, the block «To the whole
// branch» and the card of the change.
import { BRANCH_UID } from "../../../../review/uid.js";
import { BRANCH_NOTES } from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { useCompare } from "../model";
import { isOver } from "./end-state";
import { ActionError, useSay } from "./ItemActions";
import type { BranchNote } from "./state";

/** The review of the screen is over (`isOver`). */
export const useReviewOver = (): boolean => isOver(useCompare().state.pair?.liveness);

/** The button, or «withdrawn» of one taken back; nothing where no decision is taken (an older commit, a closed review). */
export function NoteWithdraw({ note }: { note: Pick<BranchNote, "id" | "withdrawn"> }) {
  const { say, busy, error, can } = useSay();
  const over = useReviewOver();
  if (note.withdrawn)
    return <span className="shrink-0 text-muted-foreground">{BRANCH_NOTES.withdrawn}</span>;
  if (!can || over) return null;
  return (
    <>
      <button
        type="button"
        disabled={busy}
        data-testid="note-withdraw"
        className="shrink-0 cursor-pointer text-foreground underline decoration-border underline-offset-3 disabled:opacity-50"
        {...decides(`withdraw:${note.id}`)}
        onClick={() => void say(BRANCH_UID, { type: "withdraw", re: note.id })}
      >
        {BRANCH_NOTES.withdraw}
      </button>
      <ActionError error={error} />
    </>
  );
}
