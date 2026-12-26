// The third state of comments that were sent, in place of the end card: the agent took them and stopped — no commit, no answer
// (`stoppedAt`, panel/agent-work.ts). It says so, and gives the way on: the agent's session continued from here, by the same
// sending the dialog «Send back to agent» makes, or an answer in its chat — it may have stopped with a question there.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StepMark } from "@/components/work";
import { sentNow } from "../../../../review/thread.js";
import { noteAbout } from "../../../../text/comment-words.js";
import { BRANCH_NOTES, DECISION, WAKE } from "../../../../text/review-words.js";
import { AGENT_NAME, ago } from "../../../../text/shell-words.js";
import { STOPPED } from "../../../../text/stopped-words.js";
import type { AgentStopped } from "../../../../types.js";
import { useNow } from "../../pairs/status-parts";
import { decides } from "../fresh-press";
import { useCompare } from "../model";
import { ChatButton } from "./ChatButton";
import { EndCard } from "./EndCard";
import { NoteWithdraw } from "./NoteWithdraw";
import { notesOfBranch, useReviewView, useStoppedAt } from "./state";

const titleOf = ({ agent }: AgentStopped) => STOPPED.title(AGENT_NAME[agent] ?? agent);

/** The card over the list: what the review came to, or that the agent stopped on what was sent. */
export function ReviewCard() {
  const { state } = useCompare();
  const at = useStoppedAt();
  // Kept here: the sending makes the comments «sent» anew, and the card that asked for the start is gone with that.
  const [failed, setFailed] = useState<string | null>(null);
  const stopped = at === null ? undefined : state.agent?.stopped;
  // There before its words: a screen reader says what comes into a region it already knows.
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {stopped && `${titleOf(stopped)}.`}
      </p>
      {failed !== null && !state.agent?.turn && (
        <p
          role="alert"
          data-testid="start-failed"
          className="mx-2.5 mt-2 shrink-0 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-2 text-ui break-words text-danger"
        >
          <b className="font-semibold">{WAKE.failed.lead}</b> {failed}
          <span className="block text-foreground">{WAKE.failed.rest}</span>
        </p>
      )}
      {at !== null && stopped ? (
        <StoppedCard at={at} stopped={stopped} onFailed={setFailed} />
      ) : (
        <EndCard />
      )}
    </>
  );
}

/** Alone what is drawn anew each second. */
function Ago({ at }: { at: number }) {
  return <>{ago(useNow(true) - at)}. </>;
}

function StoppedCard({
  at,
  stopped,
  onFailed,
}: {
  at: number;
  stopped: AgentStopped;
  /** Why the agent could not be started; null — nothing is wrong. */
  onFailed: (why: string | null) => void;
}) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const [busy, setBusy] = useState(false);
  const review = state.review?.review;
  if (!view || !review) return null;
  const { owed } = notesOfBranch(view);
  const start = () => {
    setBusy(true);
    onFailed(null);
    actions
      .returnWork()
      .then(({ agent }) => onFailed(agent?.state === "failed" ? agent.reason : null))
      .catch((e: Error) => onFailed(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <section
      data-testid="stopped-card"
      className="mx-2.5 mt-2 flex shrink-0 flex-col gap-2 rounded-lg border bg-card p-3 text-ui"
    >
      <h2 className="flex items-start gap-2 text-sm font-semibold">
        <StepMark state="warn" />
        <span className="min-w-0">{titleOf(stopped)}</span>
      </h2>
      <p className="leading-snug text-muted-foreground">
        <Ago at={at} />
        {STOPPED.text(sentNow(review), stopped.start)}
      </p>
      {owed.length > 0 && (
        <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {owed.map((n) => (
            <li key={n.id} className="border-l-2 pl-2 leading-snug" data-testid="stopped-note">
              <span className="line-clamp-2">{n.text}</span>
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
      <div className="flex flex-col gap-1.5">
        {stopped.start ? (
          <Button
            variant="pri"
            size="24"
            className="w-full"
            disabled={busy}
            data-testid="start-agent"
            {...decides("return-send")}
            onClick={start}
          >
            {STOPPED.start}
          </Button>
        ) : (
          <ChatButton label={DECISION.chatCard} size="24" className="w-full" variant="pri" />
        )}
        <Button
          variant="soft"
          size="24"
          className="w-full"
          onClick={() => actions.setSheet({ kind: "summary" })}
        >
          {DECISION.summary}
        </Button>
      </div>
    </section>
  );
}
