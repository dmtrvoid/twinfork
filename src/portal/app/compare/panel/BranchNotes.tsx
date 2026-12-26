// The block «To the whole branch»
// of the panel — what the person said to the branch as a whole, not to an item, and the agent's answers: the notes of the round
// on screen, the notes of rounds that already went back folded under «earlier rounds · N». A comment on a change of a branch told
// as reasons is in that change's card; it is here once the branch no longer has the change. A note that asks (marked, or ending in «?») says «question».
// No block, no head, while there is no note.
import { useState } from "react";
import { cn } from "@/lib/utils";
import { noteAbout } from "../../../../text/comment-words.js";
import { AGENT_DID, BRANCH_NOTES } from "../../../../text/review-words.js";
import { FoldSection } from "../../shell/FoldSection";
import { NoteWithdraw, useReviewOver } from "../review/NoteWithdraw";
import { type BranchNote, clock, notesOfBranch, useReviewView } from "../review/state";
import { Said } from "../review/Thread";
import { useNotesInCards } from "./reason-mode";

/** `now` — of the round on screen: it can be taken back, or was. */
function Note({ n, now = false }: { n: BranchNote; now?: boolean }) {
  return (
    <div
      className="rounded-lg border px-2.5 py-2 text-ui"
      data-testid="branch-note"
      data-question={n.question}
      data-withdrawn={n.withdrawn ? "" : undefined}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 text-meta text-muted-foreground">
        <span className="flex-1">
          <b className="font-semibold text-foreground">You</b> · round {n.round}
          {n.question && ` · ${BRANCH_NOTES.question}`}
        </span>
        {(now || n.withdrawn) && <NoteWithdraw note={n} />}
      </div>
      <div
        className={cn("whitespace-pre-wrap", n.withdrawn && "text-muted-foreground line-through")}
      >
        {n.change && <span className="text-muted-foreground">{noteAbout(n.change)}: </span>}
        {n.text}
      </div>
      {n.answers?.map(
        (a) =>
          a.type !== "taken" && (
            <div key={a.id} className="mt-1" data-note-answer>
              <Said
                agent
                head={`Agent · ${AGENT_DID[a.type]} · ${clock(a.at)}`}
                text={a.text ?? ""}
              />
            </div>
          ),
      )}
    </div>
  );
}

export function BranchNotes() {
  const view = useReviewView();
  const inCards = useNotesInCards();
  const all = notesOfBranch(view);
  const here = (notes: BranchNote[]) => notes.filter((n) => !inCards.has(n.id));
  const now = here(all.now);
  const withdrawn = here(all.withdrawn);
  const earlier = here(all.earlier);
  const [open, setOpen] = useState(false);
  const over = useReviewOver();
  if (!now.length && !withdrawn.length && !earlier.length) return null;
  const toTell = over ? 0 : (view?.toTell ?? []).filter((n) => !inCards.has(n.id)).length;
  return (
    <FoldSection id="branch-notes" title={BRANCH_NOTES.title} count={now.length}>
      <div className="flex flex-col gap-1.25 pb-1" data-testid="branch-notes">
        {[...now, ...withdrawn].map((n) => (
          <Note key={n.id} n={n} now />
        ))}
        {toTell > 0 && (
          <p className="px-1 text-meta text-muted-foreground" data-testid="notes-to-tell">
            {BRANCH_NOTES.willTell(toTell)}
          </p>
        )}
        {earlier.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={open}
              data-testid="branch-notes-earlier"
              onClick={() => setOpen(!open)}
              className="cursor-pointer px-1 text-left text-meta text-muted-foreground"
            >
              {open ? "⌄" : "›"} {BRANCH_NOTES.earlier(earlier.length)}
            </button>
            {open && earlier.map((n) => <Note key={n.id} n={n} />)}
          </>
        )}
      </div>
    </FoldSection>
  );
}
