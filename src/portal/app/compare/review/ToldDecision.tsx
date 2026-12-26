// What the panel's head shows of a branch told as changes (`Readiness.told`): the count — «7 of 9 accepted · 1 commented · 1 left»,
// the last of them a button that opens a change still to decide —, a segment a change, and under them the two ways on: «Send
// 1 comment to agent» and «Merge into main…». One of the two is the main button at a time: the sending once nothing is left to
// decide, the merge once nothing holds it. Every change accepted, the merge leaves the head for the end of the list (ListEnd.tsx;
// told-ways.ts says when). Of a branch nobody told the head is panel/PanelHead.tsx, the buttons DecisionBar.tsx.
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HOLD_WORDS, withoutSeeing } from "../../../../text/hold-words.js";
import { READ_ONLY_HINT } from "../../../../text/older-words.js";
import {
  BRANCH_NOTES,
  DECISION,
  NOT_TAKEN,
  OWN_LIST,
  TOLD_COUNT,
} from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { canDecide, useCompare } from "../model";
import { openLeftNow, useLeftOpens, useReasonsOn } from "../panel/reason-mode";
import { isOver } from "./end-state";
import { isHeld } from "./merge-standing";
import {
  commentsToSend,
  isToldCount,
  type ToldCount,
  useCount,
  useDecision,
  useNotTaken,
  useReviewView,
} from "./state";
import { type ToldWays, toldWaysOf } from "./told-ways";

/** What is said after the count once every change is accepted: what holds the merge, or that nothing does. */
function afterCount(count: ToldCount): string | false {
  const { standing, told, held, notes, onChanges, openInList } = count;
  if (standing === "conflict") return DECISION.conflictWithMain;
  if (standing === "ready") return DECISION.readyToMerge;
  // Accepted without seeing is said with the count itself.
  if (standing === "unviewed") return false;
  if (isHeld(standing)) return HOLD_WORDS[standing].head(held.length);
  if (standing !== "undecided" || told.open.length || told.commented.length) return false;
  const elsewhere = notes - onChanges + told.strays;
  // Every change is accepted: a comment of the person's elsewhere waits.
  return [
    elsewhere > 0 && BRANCH_NOTES.held(elsewhere, told.strays),
    openInList > 0 && OWN_LIST.held(openInList),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «7 of 9 accepted · 1 commented · 1 left»; `short` — «7 / 9 1 left», the collapsed bar's. */
export function ToldProgress({
  count,
  short,
  className,
  data,
  children,
}: {
  count: ToldCount;
  short?: boolean;
  className?: string;
  /** The numbers the chapters and the tests read (`countData`). */
  data: object;
  children?: ReactNode;
}) {
  const { actions } = useCompare();
  const view = useReviewView();
  const opens = useLeftOpens();
  const notTaken = useNotTaken();
  const { accepted, total, told } = count;
  const { open, commented } = told;
  const unseen = told.accepted.filter((r) => r.unseen).length;
  const after = afterCount(count);
  const left = TOLD_COUNT.left(open.length);
  const link =
    "cursor-pointer font-medium text-foreground underline decoration-dotted underline-offset-2";
  return (
    <div
      className={cn(
        "text-meta text-muted-foreground tabular-nums",
        short && "whitespace-nowrap",
        className,
      )}
      {...data}
    >
      <span data-reasons-count>
        {short ? `${accepted} / ${total}` : `${accepted} of ${total} accepted`}
      </span>
      {unseen > 0 && (
        <>
          {" · "}
          <b className="font-medium text-kind-changed-ink" data-testid="unseen-count">
            {withoutSeeing(unseen)}
          </b>
        </>
      )}
      {commented.length > 0 && !short && ` · ${TOLD_COUNT.commented(commented.length)}`}
      {open.length > 0 && (
        <>
          {" · "}
          {opens ? (
            <button
              type="button"
              className={link}
              title={TOLD_COUNT.leftHint}
              data-testid="open-left"
              onClick={openLeftNow}
            >
              {left}
            </button>
          ) : (
            left
          )}
        </>
      )}
      {after && ` · ${after}`}
      {view && notTaken && (
        <>
          {" · "}
          <button
            type="button"
            className={link}
            title={NOT_TAKEN.headHint}
            data-testid="not-taken-row"
            onClick={() => actions.setSheet({ kind: "return" })}
          >
            {NOT_TAKEN.head(view.round + 1)}
          </button>
        </>
      )}
      {children}
    </div>
  );
}

/** A segment a change, in the order of the list: accepted, commented (waits for the agent), still to decide. */
export const toldSegments = (told: ToldCount["told"]): Array<"done" | "commented" | "open"> =>
  [
    ...told.accepted.map((r) => ({ n: r.n, is: "done" as const })),
    ...told.commented.map((r) => ({ n: r.n, is: "commented" as const })),
    ...told.open.map((r) => ({ n: r.n, is: "open" as const })),
  ]
    .sort((a, b) => a.n - b.n)
    .map((x) => x.is);

/** The ways on of the branch on screen; null — nobody told it, its review has not come, or the review is over. */
export function useToldWays(): ToldWays | null {
  const { state } = useCompare();
  const view = useReviewView();
  const count = useCount();
  const d = useDecision();
  const listed = useReasonsOn();
  if (!d || !view || !isToldCount(count)) return null;
  return toldWaysOf({
    count,
    sends: d.canReturn,
    // The comments are with the agent: what is left to press is the dialog that says who takes them.
    sent: !!view.sent,
    conflict: d.conflict,
    can: canDecide(state),
    listed,
    over: isOver(state.pair?.liveness),
  });
}

/** «Merge into main…» of a branch told as changes, in the head or under the list. */
export function ToldMerge({
  main,
  size,
  className,
}: {
  main: boolean;
  size: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const { state, actions } = useCompare();
  const { ready } = useCount();
  const can = canDecide(state);
  return (
    <Button
      variant={main ? "pri" : "soft"}
      size={size}
      className={className}
      data-ready={ready}
      data-main={main}
      data-testid="merge"
      {...decides("merge")}
      disabled={!can}
      title={can ? undefined : READ_ONLY_HINT}
      onClick={() => actions.setSheet({ kind: "merge" })}
    >
      {DECISION.merge}
    </Button>
  );
}

/**
 * The two ways on, side by side. Nothing to send — the merge alone. Everything sent and the agent at work — its line stands
 * in place of «✓ Sent to agent» (AgentLine.tsx). A branch nobody told — nothing (DecisionBar.tsx). */
export function ToldDecision({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const count = useCount();
  const d = useDecision();
  const ways = useToldWays();
  if (!d || !view || !ways) return null;
  const { sendMain, end } = ways;
  const sends = d.canReturn && !(view.sent && state.agent?.turn);
  if (end && !sends) return null;
  const n = commentsToSend(view);
  return (
    <div className={cn("flex flex-wrap gap-1.25", className)} data-testid="told-decision">
      {sends && (
        <Button
          variant={sendMain ? "pri" : "soft"}
          size="24"
          className={cn(
            "flex-1 px-2",
            sendMain ? "font-semibold" : "bg-transparent ring-muted-foreground",
          )}
          data-testid="send"
          data-main={sendMain}
          {...decides("return")}
          onClick={() => actions.setSheet({ kind: "return" })}
        >
          {view.sent ? TOLD_COUNT.sentToAgent : n ? TOLD_COUNT.sendComments(n) : DECISION.return}
        </Button>
      )}
      {!end && (
        <ToldMerge
          main={count.ready}
          size="24"
          className={cn("flex-1 px-2", count.ready && "font-semibold")}
        />
      )}
    </div>
  );
}
