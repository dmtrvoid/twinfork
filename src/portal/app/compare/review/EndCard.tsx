// The card at the top of the item list once nothing is left to decide before it the screen said nothing after the last click. Four states, one place:
//   complete — everything accepted: «Merge into main…», «Back to chat» (when the agent has one), «Discard branch…»; with a
//              round not compared, a page being compared now — what holds it, nothing main; with changes not read — they by name,
//              and «Read the next one» the main button;
//   comments — everything looked at, some comments: «Send back to agent» is the main one, «Merge anyway…» the quiet one;
//   sent     — all the comments went out: waiting for the agent's next commit, the line over the pages will offer it;
//   merged   — the branch is in main: that is all, both versions stopped by themselves; a quiet «Stop environments» only
//              for ones that run all the same (started again, or merged past Twinfork).
// The state is a function of the review and of the pair (`endStateOf`, pure); the card only draws it.
import { type ComponentProps, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { lastRemark } from "../../../../review/thread.js";
import { shellQuote } from "../../../../shell.js";
import { noteAbout } from "../../../../text/comment-words.js";
import { HOLD_WORDS } from "../../../../text/hold-words.js";
import { MERGE } from "../../../../text/pile-words.js";
import { BRANCH_NOTES, DECISION, END, NOT_TAKEN } from "../../../../text/review-words.js";
import { STATUS_WORD } from "../../../../text/shell-words.js";
import { opensRounds, reviewedCommit } from "../../../../types.js";
import { actOnPair, usePairs } from "../../pairs/store";
import { navigate } from "../../router";
import { decides } from "../fresh-press";
import { canDecide, useCompare } from "../model";
import { ChatButton } from "./ChatButton";
import { endStateOf, isOver } from "./end-state";
import { useGoToLeft } from "./left";
import { isHeld } from "./merge-standing";
import { NoteWithdraw } from "./NoteWithdraw";
import { PathList } from "./PathList";
import { type Count, notesOfBranch, toRework, useCount, useNotTaken, useReviewView } from "./state";

/** A button of the card: the width and size are the card's, the rest is the caller's. */
const Btn = (p: ComponentProps<typeof Button>) => <Button className="w-full" size="24" {...p} />;

/** The card of a review where everything is accepted: complete, or what holds the merge. */
function completeCopy({ standing, accepted, total, held }: Count) {
  if (!isHeld(standing))
    return { glyph: "✓", title: END.complete.title, text: END.complete.text(total) };
  const { title, text } = HOLD_WORDS[standing].card;
  return {
    glyph: standing === "comparing" ? "…" : "!",
    title,
    text: text(accepted, total, held.length),
  };
}

export function EndCard() {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const notTaken = useNotTaken();
  const count = useCount();
  const goToLeft = useGoToLeft();
  const { pairs } = usePairs();
  const hash = state.view?.hash ?? state.pair?.hash;
  const pair = hash ? pairs.get(hash) : undefined;
  const known = pair ?? state.pair;
  const rework = useMemo(() => toRework(view), [view]);
  // This round's comments on the whole branch and on its changes are comments of the round too.
  const { owed: notes, withdrawn } = notesOfBranch(view);
  const onItems = rework.redo.length + rework.questions.length + rework.objected.length;
  const comments = onItems + notes.length;
  const { byEye } = count;
  const kind = endStateOf({
    liveness: known?.liveness,
    canDecide: canDecide(state),
    ready: count.decided,
    conflict: view?.conflict ?? 0,
    total: count.total,
    unseen: count.piled ? count.left : count.unseen,
    recheck: count.recheck,
    comments,
    returned: view?.sent ?? false,
    told: !!count.told,
  });
  if (!kind || !view || !hash) return null;
  const open = (k: "merge" | "return" | "discard" | "summary") => () =>
    actions.setSheet({ kind: k });
  const shown = [...rework.redo, ...rework.questions].slice(0, 3).map((item) => ({
    id: item.id,
    text: lastRemark(item)?.text,
    label: item.subject.label,
  }));
  const toTell = view.toTell?.length ?? 0;
  const over = isOver(known?.liveness);
  // Reset to main: the commit the review looked at, and the command that puts the branch back on it.
  const reviewed = known ? reviewedCommit(known) : "";
  // Everything accepted, but not «complete»: the merge is held (merge-standing.ts), and the card says by what.
  const held = kind === "complete" && !count.ready;
  const unread = held && count.standing === "unread";
  const copy = {
    complete: completeCopy(count),
    comments: { glyph: "✎", title: END.comments.title(comments), text: END.comments.text },
    // One word for one state — while nobody has taken it, «saved», as the dialog and the head say.
    sent: notTaken
      ? {
          glyph: "↑",
          title: NOT_TAKEN.cardTitle(comments),
          text: NOT_TAKEN.cardText(view.branch),
        }
      : { glyph: "↑", title: END.sent.title(comments), text: END.sent.text(view.branch) },
    merged: { glyph: "✓", title: END.merged.title, text: END.merged.text(view.branch) },
    reset: { glyph: "!", title: END.reset.title, text: END.reset.text(view.branch, reviewed) },
  }[kind];
  return (
    <section
      data-testid="end-card"
      data-end={kind}
      data-unchecked={held ? count.standing : undefined}
      className="mx-2.5 mt-2 flex shrink-0 flex-col gap-2 rounded-lg border bg-card p-3 text-ui"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span
          aria-hidden
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-semibold",
            held ? "border border-current" : "bg-foreground text-background",
          )}
        >
          {copy.glyph}
        </span>
        {copy.title}
      </h2>
      {kind === "comments" && shown.length > 0 && (
        <ul className="flex flex-col gap-1">
          {shown.map((c) => (
            <li key={c.id} className="border-l-2 pl-2 leading-snug" data-testid="end-comment">
              <span className="line-clamp-2">{c.text}</span>
              <span className="block truncate text-caption text-muted-foreground">{c.label}</span>
            </li>
          ))}
          {onItems > shown.length && (
            <li className="text-caption text-muted-foreground">
              {END.comments.more(onItems - shown.length)}
            </li>
          )}
        </ul>
      )}
      {kind === "merged" && (
        <p className="leading-snug font-medium" data-testid="end-over">
          {END.merged.over(!!known && opensRounds(known))}
        </p>
      )}
      <p className="leading-snug text-muted-foreground">
        {copy.text}
        {kind === "reset" && (
          <code
            data-testid="end-restore"
            className="mt-1 block font-mono break-all text-foreground"
          >
            {END.reset.restore(shellQuote(view.branch), reviewed)}
          </code>
        )}
      </p>
      {(kind === "comments" || kind === "sent" || (kind === "complete" && toTell > 0)) &&
        notes.length + withdrawn.length > 0 && (
          <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
            {[...notes, ...withdrawn].map((n) => (
              <li key={n.id} className="border-l-2 pl-2 leading-snug" data-testid="end-note">
                <span
                  className={cn(
                    "line-clamp-2",
                    n.withdrawn && "text-muted-foreground line-through",
                  )}
                >
                  {n.text}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-caption text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">
                    {n.change ? noteAbout(n.change) : BRANCH_NOTES.title} · round {n.round}
                  </span>
                  <NoteWithdraw note={n} />
                </span>
              </li>
            ))}
          </ul>
        )}
      {toTell > 0 && !over && (
        <p className="leading-snug text-muted-foreground" data-testid="end-to-tell">
          {BRANCH_NOTES.willTell(toTell)}
        </p>
      )}
      {unread && (
        <div
          data-testid="end-unread"
          className="rounded-md bg-kind-changed-soft px-2 py-1.5 text-kind-changed-ink"
        >
          <b className="font-semibold">{MERGE.notRead(count.held.length)}</b>
          <PathList paths={count.held} />
        </div>
      )}
      {kind === "complete" && byEye.paths.length > 0 && (
        <div
          data-testid="end-by-eye"
          className="rounded-md bg-kind-changed-soft px-2 py-1.5 text-kind-changed-ink"
        >
          <b className="font-semibold">{END.complete.byEye(byEye.paths.length, byEye.inPart)}</b>
          {/* Every file is named: a long list scrolls inside, nothing of it is folded away. */}
          <PathList paths={byEye.paths} />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {kind === "complete" && (
          <>
            {unread && (
              <Btn variant="pri" onClick={() => goToLeft("read")}>
                {MERGE.readNext}
              </Btn>
            )}
            <Btn variant={held ? "soft" : "pri"} {...decides("merge")} onClick={open("merge")}>
              {DECISION.merge}
            </Btn>
            {/* «↩ Chat» : the second way on — the next task in the agent's chat. */}
            <ChatButton
              label={DECISION.chatCard}
              size="24"
              className="w-full"
              data-testid="end-chat"
            />
            <Btn variant="soft" {...decides("discard")} onClick={open("discard")}>
              {DECISION.discard}
            </Btn>
          </>
        )}
        {kind === "comments" && (
          <>
            <Btn variant="pri" {...decides("return")} onClick={open("return")}>
              {DECISION.return}
            </Btn>
            <Btn
              variant="soft"
              className="text-danger"
              {...decides("merge-anyway")}
              onClick={open("merge")}
            >
              {DECISION.mergeAnyway}…
            </Btn>
          </>
        )}
        {kind === "sent" && (
          <Btn variant="soft" onClick={open("summary")}>
            {DECISION.summary}
          </Btn>
        )}
        {(kind === "merged" || kind === "reset") && (
          <>
            {known?.desired === "stopped" ? (
              <p className="text-muted-foreground">{END.merged.stopped}</p>
            ) : (
              <Btn
                variant={kind === "merged" ? "soft" : "pri"}
                onClick={() => void actOnPair(hash, "stop")}
              >
                {STATUS_WORD.stop}
              </Btn>
            )}
            <Btn variant="soft" onClick={() => navigate("/")}>
              {DECISION.toList}
            </Btn>
          </>
        )}
      </div>
    </section>
  );
}
