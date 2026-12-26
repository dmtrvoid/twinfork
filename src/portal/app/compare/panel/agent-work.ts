// What the review shows while the branch's agent works, from the facts the page has — the turn the keeper says is running
// (`AgentTurn`), what was sent and what the agent answered, the rounds and the pair: the steps of a sent comment in its card, and
// where the comments of a change stand for its row. Nothing is «going on» without a turn or a pair that starts, nothing is
// done without its fact. Pure; its table — agent-work.test.ts. The head's line — review/AgentLine.tsx.
import {
  answerOf,
  isAnswered,
  isLive,
  isQuestion,
  owedNotes,
  sentIn,
} from "../../../../review/notes.js";
import { allOut, sentAndOwed } from "../../../../review/thread.js";
import type { BranchNote, ReviewFile, Round } from "../../../../review/types.js";
import { COMMENT_STEPS, COMMENT_WORDS } from "../../../../text/comment-words.js";
import { AGENT_STOPPED_AFTER_MS } from "../../../../text/rules.js";
import type { AgentStopped, AgentTurn, Pair } from "../../../../types.js";

/** The pair as far as the steps read it: on which commit its branch version is, and is it on its way up. */
export type StepsPair = Pick<Pair, "status" | "older"> & { sides: { branch: { sha: string } } };

export interface CommentStep {
  id: Exclude<keyof typeof COMMENT_STEPS, "label" | "stopped">;
  /** `warn` — the agent stopped before it. */
  state: "done" | "now" | "wait" | "warn";
  name: string;
  /** When it was done (ISO), where it is known. */
  at?: string;
}

/**
 * When the agent stopped on what the person sent: its turn began after the last Send and is over, something of that Send has
 * no answer, and the branch is where it was. null — it is not so, not known, or the end is too fresh: a turn that went well
 * ends the same way, its commit or the next turn seconds away (`AGENT_STOPPED_AFTER_MS`). The one rule of the card
 * (review/StoppedCard.tsx), of the head's «not taken yet» and of a comment's steps.
 */
export function stoppedAt({
  review,
  stopped,
  pair,
  now,
}: {
  review: Pick<ReviewFile, "rounds" | "items" | "branchNotes" | "conflict"> | null;
  stopped: AgentStopped | undefined;
  pair: (StepsPair & Pick<Pair, "behind">) | null;
  now: number;
}): number | null {
  if (!review || !pair || stopped?.asked !== "review") return null;
  if (now < stopped.at + AGENT_STOPPED_AFTER_MS) return null;
  const sent = review.rounds.at(-1);
  if (!sent?.returnedAt || stopped.since < Date.parse(sent.returnedAt)) return null;
  if (!allOut(review) || !sentAndOwed(review)) return null;
  const moved = pair.older || pair.behind?.branch || pair.sides.branch.sha !== sent.branch;
  return moved ? null : stopped.at;
}

/**
 * The steps of a comment; null — it has none: not sent, taken back or settled, left without an answer behind a new commit, or
 * of a round before the last sending. The comments of the last sending keep theirs in the round their commit opened, until
 * something is sent again: that is where the new version comes up.
 */
export function stepsOf(
  n: BranchNote,
  {
    rounds,
    turn,
    pair,
    stopped = null,
  }: {
    rounds: readonly Round[];
    turn: AgentTurn | undefined;
    pair: StepsPair | null;
    /** The agent stopped then on what was sent (`stoppedAt`). */
    stopped?: number | null;
  },
): CommentStep[] | null {
  const of = isLive(n) ? sentIn(n, rounds) : undefined;
  const sent = rounds.find((r) => r.n === of);
  if (!sent) return null;
  const later = rounds.filter((r) => r.n > sent.n);
  if (
    later.length > 0 &&
    (!isAnswered(n) || !sent.returnedAt || later.some((r) => r.returnedAt !== undefined))
  )
    return null;

  const last = answerOf(n);
  const first = n.answers?.[0];
  const took = n.answers?.find((a) => a.type === "taken");
  const taken = last !== undefined;
  const answered = isAnswered(n);
  const done = last?.type === "done";
  // A question is answered in words, and so may work be: there is no code to wait for then.
  const code = done || (!isQuestion(n) && !answered);
  const step = (
    id: CommentStep["id"],
    is: { done: boolean; now?: boolean },
    at?: string,
  ): CommentStep => {
    const state = is.done ? "done" : is.now ? "now" : "wait";
    return {
      id,
      state,
      name: COMMENT_STEPS[id][state],
      ...(is.done && at !== undefined ? { at } : {}),
    };
  };

  /** The round of a commit newer than the one it was sent at, that was up in both versions. */
  const up = later.find((r) => r.branch !== sent.branch && r.readyAt !== undefined);
  const starting =
    pair?.status === "starting" && !pair.older && pair.sides.branch.sha !== sent.branch;
  // Sent again in the same round, the stamp is the later sending's: answered before it, the comment went at a time not known.
  const { returnedAt } = sent;
  const sentAt = first && returnedAt && first.at < returnedAt ? undefined : returnedAt;
  const steps = [
    step("sent", { done: true }, sentAt),
    step("taken", { done: taken, now: turn?.asked === "review" }, took?.at),
    ...(code ? [step("changing", { done, now: taken && !!turn })] : []),
    step("answer", { done: answered, now: !code && taken && !!turn }, last?.at),
    ...(code
      ? [step("version", { done: done && !!up, now: done && (!!turn || starting) }, up?.readyAt)]
      : []),
  ];
  const next = steps.find((s) => s.state !== "done");
  if (stopped !== null && !answered && !later.length && next)
    Object.assign(next, {
      state: "warn",
      name: COMMENT_STEPS.stopped,
      at: new Date(stopped).toISOString(),
    });
  return steps;
}

export type RowWork = typeof COMMENT_WORDS.inWork | typeof COMMENT_WORDS.next;

/**
 * Where the comments on one change (`notes`, its parts' too) stand while a turn runs: «in work» — the agent took one and has
 * not answered it; «next» — it has them to take. null — nothing sent waits, or no turn is known: the row says what it says
 * without one.
 */
export function rowWork(
  notes: readonly BranchNote[],
  rounds: readonly Round[],
  turn: AgentTurn | undefined,
): RowWork | null {
  if (!turn) return null;
  const waits = owedNotes(notes, rounds).filter((n) => sentIn(n, rounds) !== undefined);
  if (waits.some((n) => answerOf(n))) return COMMENT_WORDS.inWork;
  return waits.length > 0 && turn.asked === "review" ? COMMENT_WORDS.next : null;
}
