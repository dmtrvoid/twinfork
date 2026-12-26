// The person's comments that stand on no item of the list — on the whole branch, or on a change of a branch told as reasons
// (`BranchNote.reason`) — and the agent's answers to them. Each has an id the agent answers by (`twinfork reply`), as an
// item's comment has. What a comment waits for, whether it holds the merge, what the row of its change says: read here by
// `feedback.md`, the readiness, `twinfork status` and the portal alike. Pure.
import type { AgentReply, AgentState, BranchNote, ReviewFile, Round } from "./types.js";

type Rounds = readonly Pick<Round, "n" | "returnedAt">[];
/** What says which round a comment is of. */
type Placed = Pick<BranchNote, "at" | "round" | "sentIn" | "withdrawn" | "accepted" | "answers">;

/** The round the comment went back to the agent with; undefined — not sent. */
export const sentIn = (n: Placed, rounds: Rounds): number | undefined =>
  n.sentIn ??
  rounds.find((r) => r.n >= n.round && r.returnedAt !== undefined && n.at <= r.returnedAt)?.n;

/**
 * The review as the branch's file keeps it: each comment with the round it went back with — `returned`, when the file is written
 * for a return: the round that goes back now, and when. A keeper that has only the file then knows what the agent had.
 */
export function toBranch(review: ReviewFile, returned?: { round: number; at: string }): ReviewFile {
  if (!review.branchNotes) return review;
  const rounds = review.rounds.map((r) =>
    r.n === returned?.round ? { ...r, returnedAt: returned.at } : r,
  );
  const branchNotes = review.branchNotes.map((n) => {
    const sent = n.withdrawn && !n.withdrawn.sent ? undefined : sentIn(n, rounds);
    return sent === undefined ? n : { ...n, sentIn: sent };
  });
  return { ...review, branchNotes };
}

/**
 * Comments as a file of the branch brings them. A file written before it named the round says nothing of it: what is in it the
 * agent had, so none comes back as not sent.
 */
export const notesFromBranch = (notes: readonly BranchNote[]): BranchNote[] =>
  notes.map((n) => (n.sentIn === undefined ? { ...n, sentIn: n.round } : n));

/**
 * The round a comment is of: the one it went back to the agent with. Not sent yet, it is of the going round, however many
 * commits came since it was written (`BranchNote.round`): a commit answers what the agent had, not what it never saw.
 * Settled or answered without a return, it stays where it was written.
 */
export function noteRound(n: Placed, rounds: Rounds): number {
  // Taken back before the agent had it: a later return did not carry it.
  if (n.withdrawn && !n.withdrawn.sent) return n.round;
  const sent = sentIn(n, rounds);
  if (sent !== undefined) return sent;
  return isLive(n) && !n.answers?.length ? (rounds.at(-1)?.n ?? n.round) : n.round;
}

/** The comment is of the going round: what goes back with it (`feedback.md`) and what the panel shows as now. One rule for both. */
export const isOfNow = (n: Placed, rounds: Rounds): boolean =>
  noteRound(n, rounds) === (rounds.at(-1)?.n ?? 1);

/** The person has not taken it back, nor accepted the change it is on since. */
export const isLive = (n: Pick<BranchNote, "withdrawn" | "accepted">): boolean =>
  !n.withdrawn && !n.accepted;

/** Those of the going round that stand. */
export const liveNotes = <N extends Placed>(notes: readonly N[] | undefined, rounds: Rounds): N[] =>
  (notes ?? []).filter((n) => isLive(n) && isOfNow(n, rounds));

/** The agent's latest word on it; undefined — none. A word of a kind this version does not know is passed by. */
export const answerOf = (n: Pick<BranchNote, "answers">): AgentReply | undefined =>
  n.answers?.filter((a) => a.type === "taken" || a.type === "done" || a.type === "answered").at(-1);

export const noteState = (n: Pick<BranchNote, "answers">): AgentState =>
  answerOf(n)?.type ?? "waiting";

/** The agent has said its last word on it: done, or answered. */
export const isAnswered = (n: Pick<BranchNote, "answers">): boolean => {
  const state = noteState(n);
  return state === "done" || state === "answered";
};

/** The comments the agent is owed: of the going round, standing, not answered. Questions too. */
export const owedNotes = <N extends Placed>(notes: readonly N[] | undefined, rounds: Rounds): N[] =>
  liveNotes(notes, rounds).filter((n) => !isAnswered(n));

/**
 * A remark is a question when the person marked it so, or when it ends with «?» — a
 * question written in the ordinary mode («is it meant that dates are shorter?») goes to «Questions», not «To fix» — unless
 * the person made it a fix (`fix`: «Make it a fix» under the box and in the «Send back» sheet) or asked to take the change
 * out (`take`). The one rule for `feedback.md`, the «Send back» sheet and the panel's mark.
 */
export const isQuestion = (r: {
  text: string;
  question?: true;
  fix?: true;
  take?: true;
}): boolean => (r.fix || r.take ? false : r.question === true || /\?\s*$/.test(r.text.trim()));

/** Both are on one change, or on one part of it: known by its key, one for all that is said of it (changes.ts `followed`). */
export const onSameChange = (a: BranchNote, b: BranchNote): boolean =>
  a.reason !== undefined && a.reason === b.reason;

/**
 * The comments that hold the merge: each asks the agent for a commit, and none came. A question does not — it is answered in
 * words. Done frees it; words instead of the work («another change needs these lines») do not: the person has not had what
 * they asked for, and frees it by accepting the change, taking the comment back or saying another on the same change.
 */
export function holdingNotes(
  notes: readonly BranchNote[] | undefined,
  rounds: Rounds,
): BranchNote[] {
  const live = liveNotes(notes, rounds);
  return live.filter((n) => {
    if (isQuestion(n)) return false;
    const state = noteState(n);
    if (state === "done") return false;
    return state !== "answered" || !live.some((x) => onSameChange(x, n) && x.at > n.at);
  });
}

/** What was said on a change, in the one word its closed row says. */
type SaidWord = "take out" | "asked" | "answered" | "commented";

export interface Said {
  word: SaidWord;
  /** Whose turn it is: the agent's — nothing for the person to do on it; the person's — the change is to be decided again. */
  turn: "agent" | "person";
}

/**
 * What the comments on one change (`notes`, its parts' too) come to now. The last word decides: an answer — the person's
 * turn; a comment of the going round — the agent's. One the agent had and left without a word before its commit says nothing: the change is
 * to be decided, as if nobody had spoken.
 */
export function saidOf(notes: readonly BranchNote[], rounds: Rounds): Said | null {
  const last = notes
    .filter(isLive)
    .reduce<BranchNote | undefined>((a, n) => (a && a.at >= n.at ? a : n), undefined);
  if (!last) return null;
  if (isAnswered(last)) return { word: "answered", turn: "person" };
  if (!isOfNow(last, rounds)) return null;
  return {
    word: last.take ? "take out" : isQuestion(last) ? "asked" : "commented",
    turn: "agent",
  };
}

/**
 * The comments on the changes of these keys as the person accepts them (`on`), or takes the accept back. An accept is the last
 * word on a change, as it is on an item: its comments hold nothing and go nowhere, for good once something newer was said on the
 * change. One the agent had and has not answered is told as taken back; said again after that was told, it is said anew.
 */
export function settleNotes(
  review: ReviewFile,
  keys: readonly string[],
  on: boolean,
  at: string,
): ReviewFile {
  const own = new Set(keys);
  const returned = review.rounds.at(-1)?.returnedAt;
  const theirs = (n: BranchNote) => n.reason !== undefined && own.has(n.reason);
  const said = review.branchNotes?.filter(theirs) ?? [];
  let changed = false;
  const branchNotes = review.branchNotes?.map((n): BranchNote => {
    const { accepted } = n;
    if (!theirs(n) || on === !!accepted || n.withdrawn) return n;
    // A newer comment took the accept back, not the person's word that this one is settled.
    if (accepted && said.some((x) => x.at > accepted.at)) return n;
    changed = true;
    if (on) {
      const sent =
        isOfNow(n, review.rounds) && returned !== undefined && n.at <= returned && !isAnswered(n);
      return { ...n, accepted: { at, sent } };
    }
    const { accepted: _, ...rest } = n;
    const told = accepted?.sent && returned !== undefined && accepted.at <= returned;
    if (!told) return rest;
    // Said anew: not sent yet.
    const { sentIn: _sent, ...anew } = rest;
    return { ...anew, at };
  });
  return changed ? { ...review, branchNotes } : review;
}
