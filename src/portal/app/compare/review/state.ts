// What the review says about the list and the branch map, in the terms the screen draws:
// a mark and an agent pill per item, the counts of the filter chips and of the footer.
// Pure functions over the compare state.
import { useMemo } from "react";
import { addressesFor, matches, type ScreenLink } from "../../../../branchmap/templates.js";
import type { BranchMap, MapFile, RoundCode } from "../../../../branchmap/types.js";
import { neitherAnswers } from "../../../../compare/answering.js";
import {
  type EditIndex,
  type EditRow,
  editIndex,
  editRows,
  isBeingTold,
  leadOf,
} from "../../../../compare/edit-rows.js";
import { decisionsOf, groupsOf, type Standing } from "../../../../compare/groups.js";
import {
  type Entry,
  isEarlier,
  isElement,
  isLive,
  isOffPage,
  isStateLine,
} from "../../../../compare/list.js";
import { playsSteps, type QueueView } from "../../../../compare/replay.js";
import { rowUid, screenRows } from "../../../../compare/rows.js";
import { stepCauses } from "../../../../compare/step-cause.js";
import { type ByEye, byEyeOf } from "../../../../review/by-eye.js";
import {
  countsEntry,
  countsItem,
  fileWait,
  fileWaitOf,
  noFileWaits,
  rootsOf,
} from "../../../../review/counting.js";
import { saysReadyToMerge } from "../../../../review/list-ready.js";
import { isOfNow, isQuestion, liveNotes, owedNotes } from "../../../../review/notes.js";
import { heldNames } from "../../../../review/readiness.js";
import { isEdit } from "../../../../review/subject.js";
import {
  acceptOf,
  agentStateOf,
  allOut,
  conversationOf,
  fixOf,
  isOpenVerdict,
  isTaskWords,
  lastRemark,
  notTaken,
  type Owed,
  objectionsByEdit,
  objectionsOf,
  openObjections,
  owed,
  type PartVerdict,
  partMarks,
  uncheckedIn,
  verdictOf,
  withdrawalsToTell,
} from "../../../../review/thread.js";
import type {
  AgentState,
  BranchNote as BranchNoteRecord,
  Readiness,
  ReviewItem,
  Round,
  ToldStanding,
  Verdict,
} from "../../../../review/types.js";
import { fileUid } from "../../../../review/uid.js";
import { type RoundKind, type RoundSlice, roundSlice, toDecide } from "../../../../round/slice.js";
import { pathname, samePage } from "../../../../text/address.js";
import type { Side } from "../../../../types.js";
import type { CompareState } from "../model";
import { canDecide, useCompare } from "../model";
import { stoppedAt } from "../panel/agent-work";
import { comparingNow } from "../screenSays";
import { type MergeBlock, mergeBlockOf } from "./merge-block";
import {
  isDecided,
  type MergeStanding,
  mergeStandingOf,
  type StandingKnowledge,
} from "./merge-standing";

export interface Mark {
  verdict: Verdict;
  /** The remark is a question (the mark is «?» instead of «✎»). */
  question: boolean;
  /** Where the last remark stands with the agent; shown only while the remark is the verdict. */
  agent: AgentState | null;
  /**
   * The agent answered the remark in words, and the next word is the person's: of a change of the branch it is theirs to decide again
   * (the head counts it so). An answer on a difference, in a list of differences, stays with the comments.
   */
  answered?: true;
  /** `changed`: the round the accept was made in and what was accepted then. */
  accepted?: { round: number; was?: string };
  /**
   * Open objections to the Effects of this Root cause. Accepted or not, the item is not
   * done while there are any: it is listed with the remarks.
   */
  objections?: number;
  /**
   * Accepted in an earlier round and not seen in this one (its page not opened) — the
   * going round. Still accepted; the mark is muted and the branch is not ready until its page is opened.
   */
  recheck?: number;
  /** What the round on screen brought to the item (the «Round N» tab); absent — nothing, or round 1. */
  round?: RoundKind;
}

const UNSEEN: Mark = { verdict: "unseen", question: false, agent: null };

/**
 * The mark of a review item. `round` — the review's going round, where the mark says «to recheck» ; without it — the verdict alone (a count, a filter).
 */
export function markOf(item: ReviewItem | undefined, round?: number): Mark {
  if (!item) return UNSEEN;
  const objections = openObjections(item).length;
  const mark = markOfVerdict(item);
  if (objections) return { ...mark, objections };
  return round !== undefined && uncheckedIn(item, round) ? { ...mark, recheck: round } : mark;
}

function markOfVerdict(item: ReviewItem): Mark {
  const verdict = verdictOf(item);
  // What was accepted and changed since — the item's accept, or the mark on its change inside that changed.
  const accept = verdict === "changed" ? acceptOf(item) : undefined;
  if (accept) {
    return {
      verdict,
      question: false,
      agent: null,
      accepted: { round: accept.round, was: accept.was },
    };
  }
  // Fixed: the agent's «done» is its word; the card's thread says the rest (`fixOf`).
  if (verdict === "fixed") return { verdict, question: false, agent: "done" };
  if (verdict !== "remark") return { verdict, question: false, agent: null };
  const remark = lastRemark(item);
  // A task's remark of round 0 is the task itself (the import wrote it), not the person's word on what
  // the branch did: until the person accepts or comments, the task is not viewed — with the agent's state.
  if (isTaskWords(item, remark)) {
    return { verdict: "unseen", question: false, agent: agentStateOf(item) };
  }
  const agent = agentStateOf(item);
  // An edit, or a difference the keeper looked for the edit of: the review is made of the branch's edits.
  const byEdits = isEdit(item.subject) || item.edits !== undefined;
  return {
    verdict,
    question: !!remark && isQuestion(remark),
    agent,
    ...(byEdits && agent === "answered" ? { answered: true as const } : {}),
  };
}

/**
 * The item's own thread: remarks, verdicts and the agent's answers to them. An objection to an
 * Effect, its withdrawal and the answers to it are the objection's sheet, not the item's; a mark on a change
 * inside is its row's in the lens (`conversationOf`) — never «you accepted» the item.
 */
export function itemThread(item: ReviewItem): ReviewItem["thread"] {
  const objections = new Set(objectionsOf(item).map((o) => o.objection.id));
  return conversationOf(item).filter(
    (m) =>
      m.type !== "objection" &&
      m.type !== "withdraw" &&
      !(m.from === "agent" && objections.has(m.re)),
  );
}

/** The marks on an element's changes inside, as the lens's rows and the item's line show them. */
export interface PartsView {
  /** `DiffItem.part` → where it stands (`partMarks`); a part the review has not got yet — not there (unseen). */
  marks: ReadonlyMap<string, PartVerdict>;
  /** Accepted of `total`; `total` — the element's changes inside (`item.children`), not the lens's rows. */
  accepted: number;
  total: number;
}

/** `PartsView` of an entry on screen; null — no review, not an element, nothing inside to mark one by one. */
export function partsIn(view: ReviewView | null, entry: Entry | undefined): PartsView | null {
  if (!view || !entry || !isElement(entry)) return null;
  // Inside an edit nothing is accepted piece by piece: the edit is the one thing to accept.
  if (view.edits?.of.has(entry.uid)) return null;
  const kids = entry.item.children ?? [];
  if (!kids.length || kids.some((c) => !c.part)) return null;
  const item = view.byId.get(entry.uid);
  const marks = item ? partMarks(item) : new Map<string, PartVerdict>();
  const accepted = kids.filter((c) => marks.get(c.part ?? "") === "accepted").length;
  return { marks, accepted, total: kids.length };
}

/** Whether the item has anything but verdicts in its thread: a remark, an agent's word. */
export const hasConversation = (item: ReviewItem | undefined): boolean =>
  !!item && itemThread(item).some((m) => m.type === "remark" || m.from === "agent");

/** `round` — what the round on screen brought (the «Round N» tab, from the second round). */
export type ItemFilter = "all" | "unseen" | "remarks" | "accepted" | "round";

/**
 * The next word on it is the person's: never looked at, accepted and changed since, or commented and fixed by the agent since — a
 * change of the branch, answered in words too (`Mark.answered`).
 */
export const isOpenMark = (mark: Mark): boolean =>
  isOpenVerdict(mark.verdict) || mark.answered === true;

/** A remark the agent has not fixed, answered or not, or an open objection to an Effect: what is talked about. */
export const isRemarkMark = (mark: Mark): boolean => mark.verdict === "remark" || !!mark.objections;

export function matchesMark(filter: ItemFilter, mark: Mark): boolean {
  if (filter === "all") return true;
  if (filter === "unseen") return isOpenMark(mark);
  if (filter === "remarks") return isRemarkMark(mark);
  if (filter === "round") return mark.round !== undefined;
  return mark.verdict === "accepted" && !mark.objections;
}

export interface ReviewView {
  byId: Map<string, ReviewItem>;
  readiness: NonNullable<CompareState["review"]>["readiness"];
  /** Rounds so far; the thread shows «round N» from the second on. */
  round: number;
  /** The rounds themselves: which of them a comment is of (`noteRound`). */
  rounds: readonly Round[];
  branch: string;
  /** Everything said is with the agent, its commit is awaited (`allOut`). */
  sent?: boolean;
  /** Sent, and the agent has not said it has them (`notTaken`). */
  notTaken?: boolean;
  /** Notes the agent has and the person took back since: the next return tells it (`withdrawalsToTell`). */
  toTell?: BranchNoteRecord[];
  /** Files of the conflict the last merge into main stopped on (`ReviewFile.conflict`); missing or 0 — none remembered. */
  conflict?: number;
  /** What the round on screen brought, item by item; null or absent — round 1. */
  slice?: RoundSlice | null;
  /** The comments on the whole branch, every round's (`ReviewFile.branchNotes`); absent — none. */
  branchNotes?: BranchNoteRecord[];
  /** The edits the review is made of, and which each difference comes from; null or absent — not made of edits. */
  edits?: EditIndex | null;
  /** The open objections each edit holds through its differences (`objectionsByEdit`); absent — none. */
  objected?: ReadonlyMap<string, number>;
}

/**
 * The view of each review the keeper told: one index per review and round's code, however many cards read it. The
 * round's code is the branch map's: another map of the same review is another view.
 */
const views = new WeakMap<
  NonNullable<CompareState["review"]>,
  { code: RoundCode | undefined; view: ReviewView }
>();

/** The review indexed by item id; null while the keeper has not told it. */
export function useReviewView(): ReviewView | null {
  const { state } = useCompare();
  return viewOf(state.review, state.branchmap?.round);
}

/**
 * Sent, and nobody has taken it — for the screen: `ReviewView.notTaken`, but not while a turn runs that works through what was
 * sent, nor once that agent has stopped. Its line in the head (AgentLine.tsx), its card (StoppedCard.tsx) say more.
 */
export function useNotTaken(): boolean {
  const { state } = useCompare();
  const stopped = useStoppedAt() !== null;
  return useReviewView()?.notTaken === true && state.agent?.turn?.asked !== "review" && !stopped;
}

/**
 * When the agent stopped on what was sent, with no commit and no answer (`stoppedAt`); null — it did not, or it is not known.
 * The moment it is first said comes as a state of the store: the controller asks the keeper anew then.
 */
export function useStoppedAt(): number | null {
  const { state } = useCompare();
  return stoppedAt({
    review: state.review?.review ?? null,
    stopped: state.agent?.stopped,
    pair: state.pair,
    now: Date.now(),
  });
}

/** The record is an item of a review made of edits, or was one: not something inside an edit, nor beside the items. */
const isItself = (i: ReviewItem, edits: EditIndex): boolean =>
  edits.counted.has(i.id) ||
  (i.gone !== undefined && isEdit(i.subject) && i.subject.tier !== "basket");

/** `useReviewView` of a review in hand (the keys read it outside a drawing); `code` — the branch map's round. */
export function viewOf(review: CompareState["review"], code?: RoundCode): ReviewView | null {
  if (!review) return null;
  const had = views.get(review);
  if (had && had.code === code) return had.view;
  const byId = new Map(review.review.items.map((i) => [i.id, i]));
  const round = review.review.rounds.at(-1)?.n ?? 1;
  const edits = editIndex(review.review.items, round);
  const view: ReviewView = {
    byId,
    edits,
    ...(edits
      ? { objected: objectionsByEdit(review.review.items, new Set(edits.edits.map((i) => i.id))) }
      : {}),
    readiness: review.readiness,
    round,
    rounds: review.review.rounds,
    branch: review.review.branch,
    sent: allOut(review.review),
    notTaken: notTaken(review.review),
    toTell: withdrawalsToTell(review.review),
    conflict: review.review.conflict?.files.length ?? 0,
    branchNotes: review.review.branchNotes ?? [],
    // Of a review made of edits the round brought edits: the differences and the files are inside them.
    slice: roundSlice(
      [...byId.values()].filter((i) => !edits || isItself(i, edits)),
      round,
      code,
    ),
  };
  views.set(review, { code, view });
  return view;
}

/**
 * The mark of a review item as every place draws it — the card, the rail's cell, the collapsed bar, the files under
 * «Off the page»: with the going round, so an item accepted in an earlier round and not seen in this one says «to
 * recheck» everywhere alike In a loop — `markIn`, as a hook —
 * `useMarkOf`.
 */
export function markIn(view: ReviewView | null, uid: string | null | undefined): Mark {
  // A difference is decided with its edit: of several, the one still to decide says it.
  const of = (uid && view?.edits?.of.get(uid)) || [];
  const marks = of.map((e) => markIn(view, e));
  const told = marks.find(isRemarkMark) ?? marks.find(isOpenMark) ?? marks[0];
  if (told) return told;
  const mark = withObjected(view, uid, markOf(uid ? view?.byId.get(uid) : undefined, view?.round));
  const round = uid ? view?.slice?.kinds.get(uid) : undefined;
  return round ? { ...mark, round } : mark;
}

/** The mark of an edit with the objections made at its differences: they hold it as one's own do. */
function withObjected(view: ReviewView | null, uid: string | null | undefined, mark: Mark): Mark {
  const n = uid ? (view?.objected?.get(uid) ?? 0) : 0;
  return n ? { ...mark, objections: (mark.objections ?? 0) + n } : mark;
}

/** Of `uids`, the ones still open — what a group's «Accept» takes, what «Decide» and J / K count. */
export const openIn = (view: ReviewView | null, uids: readonly string[]): string[] =>
  uids.filter((uid) => matchesMark("unseen", markIn(view, uid)));

/**
 * Of `uids`, the ones accepted — what a group's «Undo» takes back: this round's and an earlier round's alike (the count
 * «K of N accepted» counts both, `tally`).
 */
export const acceptedIn = (view: ReviewView | null, uids: readonly string[]): string[] =>
  uids.filter((uid) => markIn(view, uid).verdict === "accepted");

/** The person's newest message in a thread (by time; the thread's order breaks a tie); undefined — none. */
export function newestPersonMessage<M extends { from: string; at: string }>(
  thread: readonly M[],
): M | undefined {
  let last: M | undefined;
  for (const m of thread) if (m.from === "person" && (!last || m.at >= last.at)) last = m;
  return last;
}

/** The fix round: the agent's turn ended with fixes that wait for the person — what the line over «Decide» and the frames' tag say. */
export interface FixTurn {
  /** The round the agent's commit opened — the one after its latest «done», never past the going one. */
  round: number;
  /** When it said its latest «done» (ISO). */
  at: string;
  /** The items to check, the review's order. */
  ids: string[];
}

const fixTurns = new WeakMap<ReviewView, FixTurn | null>();

/** The fixes to check in the review — the counted items the agent fixed since the person's comment; null — none. */
export function fixTurnOf(view: ReviewView | null): FixTurn | null {
  if (!view) return null;
  if (fixTurns.has(view)) return fixTurns.get(view) ?? null;
  const items = [...view.byId.values()];
  const roots = rootsOf(items, view.round);
  const fixes = items.flatMap((i) => {
    const fix = countsItem(i, roots) ? fixOf(i) : undefined;
    return fix ? [{ id: i.id, done: fix.done }] : [];
  });
  const at = fixes.reduce((t, f) => (f.done.at > t ? f.done.at : t), "");
  const after = Math.max(0, ...fixes.map((f) => f.done.round + 1));
  const turn: FixTurn | null = fixes.length
    ? { round: Math.min(view.round, after), at, ids: fixes.map((f) => f.id) }
    : null;
  fixTurns.set(view, turn);
  return turn;
}

/** `fixTurnOf` the review on screen. */
export const useFixTurn = (): FixTurn | null => fixTurnOf(useReviewView());

/** `markIn` of the review on screen. */
export function useMarkOf(uid: string | null | undefined): Mark {
  return markIn(useReviewView(), uid);
}

export interface ListCounts {
  all: number;
  unseen: number;
  remarks: number;
  accepted: number;
}

/** How a record stands with the count. */
const standingOf = (mark: Mark): Standing =>
  isOpenMark(mark) ? "open" : isRemarkMark(mark) ? "remark" : "accepted";

/** The groups of changes the count folds; none in a list of the branch's edits. */
const groupsIn = (entries: Entry[], view: ReviewView | null) =>
  view?.edits ? [] : groupsOf(entries);

/**
 * The chips' numbers: the records of the review that count (src/review/counting.ts — the one table the head's
 * «N of M» and the foot read too), each by its mark: tasks of every app, files by their group, never a line of
 * state or an element under a data root; the members of a group count once (`decisionsOf`). So `all` is the head's `total`. With no review yet `entries` are what there
 * is to count. No count of the echo here: it grew with every page looked at.
 */
export function listCounts(entries: Entry[], view: ReviewView | null): ListCounts {
  const held = countedStandings(entries, view);
  const by = { open: 0, remark: 0, accepted: 0 };
  for (const s of held.values()) by[s]++;
  // The members of a group count once (`decisionsOf`): their marks give way to the group's.
  for (const d of decisionsOf(groupsIn(entries, view), (uid) => held.get(uid) ?? null)) {
    for (const s of ["open", "remark", "accepted"] as const) by[s] -= d.counts[s];
    by[d.standing]++;
  }
  return {
    all: by.open + by.remark + by.accepted,
    unseen: decideUnits(entries, view, held).length,
    remarks: talkedOf(entries, view, held),
    accepted: by.accepted,
  };
}

/**
 * The records «Comments» lists (`isRemarkMark`), a group once. A change the agent answered in words is there and in «Decide» too: the
 * talk is on it, and the next word is the person's.
 */
function talkedOf(
  entries: Entry[],
  view: ReviewView | null,
  held: ReadonlyMap<string, Standing>,
): number {
  if (!view) return 0;
  const talked = [...held.keys()].filter((uid) =>
    isRemarkMark(withObjected(view, uid, markOf(view.byId.get(uid)))),
  );
  if (!talked.length) return 0;
  const groupOf = new Map<string, string>();
  for (const g of groupsIn(entries, view)) {
    const members = g.members.filter((uid) => held.has(uid));
    if (members.length > 1) for (const uid of members) groupOf.set(uid, g.key);
  }
  return new Set(talked.map((uid) => groupOf.get(uid) ?? uid)).size;
}

/**
 * Every record the chips count, by its mark: the review's (`heldBy`) — with no review yet the entries as the review would
 * hold them — less the steps done in one version that stand under their element (decided with it).
 */
export function countedStandings(entries: Entry[], view: ReviewView | null): Map<string, Standing> {
  const held = new Map<string, Standing>();
  if (!view) {
    // The one table here too: an entry as the review would hold it (no thread, no roots yet).
    for (const e of entries) if (countsEntry(e)) held.set(e.uid, standingOf(markOf(undefined)));
  } else {
    for (const [uid, s] of heldBy(view)) held.set(uid, s);
  }
  for (const step of stepCauses(entries).keys()) held.delete(step);
  return held;
}

/** One decision «Decide» counts: a group of changes, or «Nothing differs» (its key, its members held), or one record (its uid alone). */
export interface DecideUnit {
  id: string;
  members: string[];
}

/**
 * What «Decide»'s chip counts, decision by decision (`listCounts(…).unseen` is its length): the open records, a group of
 * two held members or more folded into one unit — open while a member is open and none is a remark (`decisionsOf`).
 * Of the branch's edits as its head counts what is left (`Readiness.decisions`): a card each, «Nothing differs» as one, each row of
 * «Cannot be shown» until it is read. The «Decide» journal's set (src/compare/decide-log.ts).
 */
export function decideUnits(
  entries: Entry[],
  view: ReviewView | null,
  held: ReadonlyMap<string, Standing> = countedStandings(entries, view),
): DecideUnit[] {
  const out: DecideUnit[] = [];
  const folded = new Set<string>();
  for (const g of groupsIn(entries, view)) {
    const members = g.members.filter((uid) => held.has(uid));
    if (members.length < 2) continue;
    for (const uid of members) folded.add(uid);
    const stands = members.map((uid) => held.get(uid));
    if (!stands.includes("remark") && stands.includes("open")) out.push({ id: g.key, members });
  }
  // Told as reasons, the blocks are of its changes: no record of this list is a row of them.
  const same = new Set(view?.readiness.same.map((r) => r.id));
  const reads = new Map(view?.readiness.reads.map((r) => [r.id, r.read]));
  const inBlock: string[] = [];
  for (const [uid, s] of held) {
    const read = reads.get(uid);
    if (folded.has(uid) || read || (s !== "open" && read === undefined)) continue;
    if (same.has(uid)) inBlock.push(uid);
    else out.push({ id: uid, members: [uid] });
  }
  if (inBlock.length) out.push({ id: "same", members: inBlock });
  return out;
}

/** Every record of the review the count holds, by how it stands (`countsItem`, the one table). */
export function heldBy(view: ReviewView): Map<string, Standing> {
  const items = [...view.byId.values()];
  const roots = rootsOf(items, view.round);
  const held = new Map<string, Standing>();
  for (const i of items)
    if (countsItem(i, roots)) held.set(i.id, standingOf(withObjected(view, i.id, markOf(i))));
  return held;
}

/**
 * The review's count — one source for every place that says it the head's «N of M accepted · K to recheck · L left», its segments and ring, the chips, the rail's
 * «A/T», the collapsed bar, the toolbar's pill, the decision. The unit is the decision: the keeper counts
 * them (`Readiness.decisions`, review/decisions.ts) and the sidebar, the CLI, the merge say the same; with no review yet —
 * the entries there are to count, none accepted.
 */
export interface Count {
  accepted: number;
  total: number;
  /** Not accepted: `total − accepted`; of the branch's changes (`piled`) — what is left to the person, the sum of the three below. */
  left: number;
  /**
   * What is decided are the changes of the branch — its edits, or the reasons it is told as: what is left is said by what the
   * person does about it. False — a list of differences, with one «N left».
   */
  piled: boolean;
  /** Cards to be shown, and shown but not decided. */
  toShow: number;
  /** «Nothing differs» waits for its one accept. */
  toAccept: number;
  /** What cannot be shown and is not read; no part of `total`. */
  toRead: number;
  /** Of the changes, those with a comment that waits for the agent. */
  commented: number;
  /** Accepted in an earlier round, not checked in this one in `accepted`. */
  recheck: number;
  /** Open objections to Effects: each holds the branch. */
  objections: number;
  /** Where the merge stands (merge-standing.ts): the head, the card, the dialog and the buttons read this alone. */
  standing: MergeStanding;
  /** `standing` is «ready»: the one «ready to merge» of the screen. */
  ready: boolean;
  /** Everything is accepted and the merge is the person's to take: ready, or held by what «Merge anyway» goes past. */
  decided: boolean;
  /** The chips (`listCounts`): nobody has decided on it now; a comment or an open objection. */
  unseen: number;
  remarks: number;
  /** This round's comments on the whole branch (`Readiness.notes`): each holds the merge as a comment on an item does. */
  notes: number;
  /** Of them, those on its changes. */
  onChanges: number;
  /** Of `total` and `accepted`, the files (`Readiness.files`): only files — «Nothing to accept». */
  files: Readiness["files"];
  /** The files accepted by looking, where the comparison did not see the edit (review/by-eye.ts). */
  byEye: ByEye;
  /** Of `left`, the items under «Earlier states» nobody has said a word on (`Readiness.earlier`). */
  earlier: number;
  /** The «Round N» tab — its round and what it lists (gone ones are told, not counted); absent — round 1. */
  round?: { n: number; count: number };
  /** The chip «All» of the list: `total`, or — the branch told as changes — what Twinfork's own list holds. */
  listed: number;
  /** What the hold of `standing` is about, by name (`heldNames`). */
  held: string[];
  /** The branch is told as changes (`Readiness.told`): the numbers above are theirs. Absent — the list is what is decided. */
  told?: ToldStanding;
  /** Of a branch told as changes, the items of Twinfork's own list the person spoke on: they hold the merge. */
  openInList: number;
}

/** `Count` of a branch told as changes. */
export type ToldCount = Count & { told: ToldStanding };
export const isToldCount = (c: Count): c is ToldCount => c.told !== undefined;

/** What the screen knows of the merge besides the review (`mergeStandingOf`). */
type ScreenKnowledge = Omit<StandingKnowledge, "readiness">;
const NOTHING_ELSE: ScreenKnowledge = {
  over: false,
  block: null,
  paused: false,
  comparing: false,
};

/** `Count` of the review (the keeper's readiness) — or, before it, of the list's entries. */
export function countOf(
  view: ReviewView | null,
  entries: Entry[],
  screen: ScreenKnowledge = NOTHING_ELSE,
): Count {
  const chips = listCounts(entries, view);
  if (!view) {
    const total = chips.all;
    const { unseen, remarks } = chips;
    return {
      accepted: 0,
      total,
      left: total,
      piled: false,
      toShow: 0,
      toAccept: 0,
      toRead: 0,
      commented: 0,
      recheck: 0,
      objections: 0,
      standing: "undecided",
      ready: false,
      decided: false,
      unseen,
      remarks,
      notes: 0,
      onChanges: 0,
      files: { total: 0, accepted: 0, byWait: noFileWaits(), partPages: 0, unshownLines: 0 },
      byEye: { paths: [], inPart: false },
      earlier: entries.filter(isEarlier).length,
      listed: total,
      held: [],
      openInList: 0,
    };
  }
  const { objections } = view.readiness;
  const standing = mergeStandingOf({ ...screen, readiness: view.readiness });
  // Decisions, not items: a group is one, a step under its element goes with it. The keeper counts them from the
  // review's own subjects, so the sidebar, the CLI and the merge say the same two numbers.
  const { total, accepted, recheck, earlier, toShow, toAccept, toRead } = view.readiness.decisions;
  const { told, reads } = view.readiness;
  const piled = !!told || !!view.edits;
  const left = piled ? toShow + toAccept + toRead : total - accepted;
  const byEye = byEyeOf([...view.byId.values()], view.round);
  return {
    accepted,
    total,
    left,
    piled,
    toShow,
    toAccept,
    toRead,
    commented: told
      ? told.commented.length
      : view.readiness.open.filter((id) => waitsForAgent(view.byId.get(id))).length,
    listed: told ? chips.all : total + (view.edits ? reads.length : 0),
    held: heldNames(view.readiness, standing),
    openInList: told ? view.readiness.open.length : 0,
    ...(told ? { told } : {}),
    recheck,
    objections,
    standing,
    ready: standing === "ready",
    decided: isDecided(standing),
    // One number with the head: the list of the edits is what it counts. Told as reasons, the list is a check under them.
    unseen: view.edits && !told ? left : chips.unseen,
    // «Comments 0» at «To the whole branch 2»: what the agent owes on the branch and on its changes are comments too.
    // Told as changes, those stand by the changes: the chips are of the list under them.
    remarks: chips.remarks + (told ? 0 : notesOfBranch(view).owed.length),
    notes: view.readiness.notes,
    onChanges: view.readiness.onChanges,
    files: view.readiness.files,
    // What of the list was accepted by a look is said of the list: the changes say their own.
    byEye: told ? { ...byEye, paths: [] } : byEye,
    earlier,
    ...(view.slice ? { round: { n: view.slice.n, count: roundCount(view.slice) } } : {}),
  };
}

/** A comment of the person's on it is with the agent, or goes to it: nothing is theirs to do there. */
export const waitsForAgent = (item: ReviewItem | undefined): boolean =>
  !!item && !!owed(item).remark;

/** What the «Round N» tab counts — every item the round brought but the gone ones (told, nothing to decide). */
const roundCount = (slice: RoundSlice): number => [...slice.kinds.values()].filter(toDecide).length;

/**
 * The merge would refuse the branch by its code whatever the items say — in main already, set back
 * to it («reset»), new code the review has not taken up, a snapshot (review/list-ready.ts, the list's rule): nothing
 * on screen says «ready to merge», the merge is no main button. The pair as the keeper's events last told it; none yet —
 * nothing to say against the items.
 */
function useSettled(): boolean {
  const pair = useCompare().state.pair;
  return pair !== null && !saysReadyToMerge(pair, true);
}

/** The count of the review on screen (`countOf`): one per review and list, however many places read it. */
export const useCount = (): Count => useCountBut(null);

/** The same count as if the merge were not blocked by `but`, nor the pair say so: what else stands before the merge. */
export function useCountBut(but: MergeBlock["kind"] | null): Count {
  const { state } = useCompare();
  const view = useReviewView();
  const settled = useSettled();
  const known = useMergeBlock();
  const skip = but !== null && known?.kind === but;
  const over = settled && !skip;
  const block = skip ? null : known;
  const paused = neitherAnswers(state.unavailable);
  const comparing = comparingNow(state);
  return useMemo(
    () => countOf(view, state.entries, { over, block, paused, comparing }),
    [view, state.entries, over, block, paused, comparing],
  );
}

/** Why a merge now would fail, as far as the screen knows (`mergeBlockOf`); null — nothing known. */
export function useMergeBlock(): MergeBlock | null {
  const { state } = useCompare();
  const remembered = state.review?.review.conflict;
  const { behind, snapshot, start } = state.pair ?? {};
  return useMemo(
    () => mergeBlockOf({ remembered, behind, snapshot, start }),
    [remembered, behind, snapshot, start],
  );
}

/** What of the screen the order of the list stands on. */
type OnScreen = Pick<CompareState, "tasks" | "app"> &
  Partial<Pick<CompareState, "path" | "walk" | "alone" | "landed">>;

/** The list's items in the screen's order (`on` — the tasks and the app on screen, src/compare/rows.ts). */
function inOrder(entries: Entry[], review: CompareState["review"], on: OnScreen): string[] {
  const index = editsOf(review);
  const rows = screenRows(
    entries,
    on.tasks,
    on.app,
    index && { index, path: on.path ?? "", walk: on.walk?.on, alone: on.alone, landed: on.landed },
  );
  return rows.flatMap((r) => ("task" in r ? [] : [rowUid(r)]));
}

/** Those of them still to decide. */
export function openInOrder(s: Pick<CompareState, "entries" | "review"> & OnScreen): string[] {
  const byId = new Map(s.review?.review.items.map((i) => [i.id, i]));
  return inOrder(s.entries, s.review, s).filter((uid) => isOpenMark(markOf(byId.get(uid))));
}

/**
 * The item to go to once `from` is accepted: the next in the screen's order nobody has decided on yet, round to the top; null —
 * every other item has a verdict.
 */
export function nextUnseen(
  entries: Entry[],
  review: CompareState["review"],
  from: string,
  on: OnScreen = { tasks: [], app: null },
): string | null {
  const list = inOrder(entries, review, on);
  const byId = new Map(review?.review.items.map((i) => [i.id, i]));
  const at = list.indexOf(from);
  for (let k = 1; k <= list.length; k++) {
    const uid = list[(at + k) % list.length];
    if (uid && uid !== from && isOpenMark(markOf(byId.get(uid)))) return uid;
  }
  return null;
}

/** Which edit each difference comes from, as the going round has it; null — no review. */
export const editsOf = (review: CompareState["review"]): EditIndex | null =>
  review ? editIndex(review.review.items, review.review.rounds.at(-1)?.n ?? 0) : null;

/**
 * What the screen does as it opens: select the first item nobody has looked at of the page in
 * front; with none there, open the page of the first such item of the list — by its address, not
 * by replaying clicks into a dialog — and, `landed` there, select one of its items on screen.
 */
export function openingStep(
  s: Pick<CompareState, "entries" | "review" | "selection" | "path"> &
    Partial<Pick<CompareState, "alone" | "landed" | "app">>,
  landed: boolean,
  leads: Leads = () => false,
): OpeningStep | null {
  // A task the person picked is a choice too.
  if (s.selection) return null;
  const index = editsOf(s.review);
  if (index) return openingEdit(s, index, landed, leads);
  const onPages = s.entries.filter((e) => !isOffPage(e) && !isStateLine(e));
  const live = onPages.filter(isLive);
  if (live.length) {
    const uid = nextUnseen(live, s.review, "");
    return uid ? { select: uid } : null;
  }
  if (landed) return null;
  const uid = nextUnseen(onPages, s.review, "");
  return pageOf(
    onPages.find((e) => e.uid === uid),
    s,
  );
}

/** What the screen does by itself as it opens: `app` — the page is of that web app, not of the one on screen. */
export type OpeningStep = { select: string } | { open: string; app?: string };

/** The page a difference was seen on, unless it is the one on screen. */
function pageOf(
  e: Entry | undefined,
  s: Pick<CompareState, "path"> & Partial<Pick<CompareState, "app">>,
): OpeningStep | null {
  if (!e?.page) return null;
  if (e.app && s.app && e.app !== s.app) return { open: e.page, app: e.app };
  return e.page !== s.path ? { open: e.page } : null;
}

/** Choosing the edit opens another page: the one its code is on (edit-way.ts). */
export type Leads = (row: EditRow) => boolean;

/**
 * The same in a list of edits: the first one this page shows nobody has looked at; it shows none — the first such edit of the list,
 * gone to as one chosen there is: to the page it was seen on, else to the one its code is on (`leads`). That one is on this very
 * page, after an action, or nothing leads to it — the page where another was seen; none was — the screen stays, its list says the
 * ways.
 */
function openingEdit(
  s: Pick<CompareState, "entries" | "review" | "path"> &
    Partial<Pick<CompareState, "alone" | "landed" | "app">>,
  index: EditIndex,
  landed: boolean,
  leads: Leads,
): OpeningStep | null {
  const byId = new Map(s.review?.review.items.map((i) => [i.id, i]));
  const { here, next } = editRows(s.entries, index, s.path, undefined, s.alone, s.landed);
  const left = (r: EditRow) => isOpenMark(markOf(byId.get(r.uid)));
  const first = here.find(left);
  if (first) return { select: first.uid };
  if (landed || here.length) return null;
  const open = next.filter(left);
  if (open[0] && !leadOf(open[0]) && leads(open[0])) return { select: open[0].uid };
  return pageOf(
    open.map(leadOf).find((e) => e?.page),
    s,
  );
}

type OpeningView = Pick<
  CompareState,
  "entries" | "review" | "selection" | "path" | "status" | "diff" | "requests" | "held"
>;

/** The page the screen opens on, and what plays in the versions meanwhile. */
type OpeningScreen = OpeningView & {
  scenarios: Pick<QueueView, "active" | "current">;
  openFile?: CompareState["openFile"];
  /**
   * The keeper's places of the review's edits are here (or could not be read): where an edit's records are is known. false —
   * on their way; absent — a screen that has none to wait for.
   */
  placesKnown?: boolean;
} & Partial<Pick<CompareState, "branchmap" | "failed" | "alone" | "landed" | "app">>;

/**
 * The edits of the branch are not in the review yet, or the map that knows their pages is not here, or the places that know their
 * records: a new review's come with the keeper's first map, a moment after the page is compared, its places right after it. A map
 * that could not be read brings nothing more.
 */
const editsComing = (s: OpeningScreen): boolean =>
  s.branchmap === null
    ? !s.failed?.includes("branchmap")
    : (!editsOf(s.review) && !!s.branchmap?.edits?.length) || s.placesKnown === false;

/**
 * The page in front is compared and its list stands: the review and the page are there and — on a page with React
 * facts — its requests read (until then an element may still go under a data root; what
 * waits for base's second open too), the list does not hold and no entry waits for its data item. The screen
 * opens on its first item from then (`Opening`), and tells the keeper the round's page was compared (`SeenUpdate.opened`).
 * A page a version did not draw (`not-drawn`) is not compared: the screen stays on it and tells the keeper nothing. Nor is the
 * sign-in page a version is stuck on (`login-failed`): led away from it, the screen would review a guest's pages and say nothing.
 */
export const pageCompared = (s: OpeningView): boolean =>
  !!s.review &&
  s.status === "ready" &&
  s.diff.state !== "not-drawn" &&
  s.diff.state !== "login-failed" &&
  !comparingNow(s);

/**
 * The screen opening on its first item nobody has looked at, once per screen (openingStep): it
 * waits for the review and the page in front — and, on a page with React facts, for the page's
 * requests: until they are read, an element may still go under a data root —, and
 * for the list while it holds (a version is still drawing the page, nothing is live yet).
 * Opening another page, it waits to land there; the person going elsewhere ends it.
 *
 * Its choice is followed until the person makes one of their own: the list
 * moving it to the root it went under keeps it the screen's; the item leaving the list with nothing selected
 * (its page drew anew — a dev server reloaded the documents, a page still drawing was compared) opens the
 * screen again; anything else is the person's — it ends.
 */
export class Opening {
  private at:
    | { phase: "wait"; from?: string }
    | { phase: "landing"; from: string; to: string; app?: string }
    | { phase: "chosen"; uid: string }
    | null = { phase: "wait" };

  /** What to do now; null — nothing yet, or nothing any more. */
  next(s: OpeningScreen, leads?: Leads): OpeningStep | null {
    // A scenario plays — the agent's, walked on opening (scenarios/autoplay.ts), or the person's: its last step is where
    // the screen stands, the opening is over. The screen's own way to the first item's page is no scenario (`playsSteps`).
    if (playsSteps(s.scenarios)) this.at = null;
    if (this.at?.phase === "chosen") this.follow(this.at.uid, s);
    const at = this.at;
    if (!at || at.phase === "chosen") return null;
    if (!pageCompared(s)) return null;
    if (at.phase === "landing") {
      const there = s.path === at.to && (!at.app || s.app === at.app);
      if (!there && s.path === at.from) return null; // still on the way
      if (!there) {
        this.at = null; // the person went elsewhere
        return null;
      }
    }
    // Which edit a difference on screen comes from the keeper tells a moment later: until then no edit is «on this page».
    const index = editsOf(s.review);
    if (index && s.entries.some((e) => isBeingTold(e, index))) {
      if (at.phase === "wait") at.from ??= s.path;
      return null;
    }
    // While it waited a file's lines were opened: the person is at them.
    if (s.openFile) {
      this.at = null;
      return null;
    }
    // Another page came while it waited — the person's, or the app's own redirect: an item of that page, never away from it.
    const moved = at.phase === "wait" && at.from !== undefined && at.from !== s.path;
    const step = openingStep(s, at.phase === "landing" || moved, leads);
    // This page shows nothing, and what would say where to go is on its way.
    if (!step && at.phase === "wait" && !s.selection && editsComing(s)) {
      at.from ??= s.path;
      return null;
    }
    this.at = !step
      ? null
      : "open" in step
        ? { phase: "landing", from: s.path, to: step.open, ...(step.app ? { app: step.app } : {}) }
        : { phase: "chosen", uid: step.select };
    return step;
  }

  /** The person put another list on screen (another app, the login mode): its choice is not followed there. */
  unfollow(): void {
    if (this.at?.phase === "chosen") this.at = null;
  }

  /** After its choice `uid`: still the screen's, gone with its item (open again), or the person's (over). */
  private follow(uid: string, s: OpeningView): void {
    const sel = s.selection;
    if (sel && sel.kind !== "task" && sel.uid === uid) return;
    // An entry the screen chose went into its edit: the choice is the screen's still.
    if (sel?.kind === "edit" && sel.entry === uid) this.at = { phase: "chosen", uid: sel.uid };
    if (sel?.kind === "edit" && sel.entry === uid) return;
    const had =
      s.entries.find((e) => e.uid === uid) ?? editsOf(s.review)?.edits.find((i) => i.id === uid);
    if (!sel && !had) this.at = { phase: "wait" };
    else if (sel?.kind === "entry" && had && "under" in had && had.under === sel.uid)
      this.at = { phase: "chosen", uid: sel.uid };
    else this.at = null;
  }
}

/**
 * A file the screen has not shown and that waits for a card of its own: not seen yet (the files
 * «not checked»; the unlinked ones are their own group), or a component drawn there only on hover (`passing`). The table's answer (`fileWait`), not a rule of its own.
 */
export const isNotChecked = (f: MapFile): boolean =>
  fileWait(f.at) === "not-checked" && (f.at.group === "unseen" || f.at.group === "behind-action");

/**
 * Files of the branch that wait for a verdict of their own (`fileWaits`: not seen, behind an action,
 * no item points to them) and nobody accepted by hand. The foot, the tab's badge and the return sheet
 * count these; so does `feedback.md`.
 */
export function unseenFiles(files: MapFile[], view: ReviewView | null): MapFile[] {
  const roots = rootsOfView(view);
  // In a review made of edits no file waits: its lines are in the edits.
  if (roots.byEdit) return [];
  return files.filter(
    (f) =>
      fileWaitOf(f.at, f.path, roots.files, roots.same) !== null &&
      markOf(view?.byId.get(fileUid(f.path))).verdict !== "accepted",
  );
}

/**
 * «One cause — one item»: the files the Root causes of this round's items are in — judged
 * through those items (`fileWaitOf`), so the panel shows no card of their own, not even in the beat before the branch
 * map puts them under «seen». A page compared in part is another matter: the file waits for what was not compared.
 */
export const rootsOfView = (view: ReviewView | null): ReturnType<typeof rootsOf> =>
  view
    ? rootsOf([...view.byId.values()], view.round)
    : {
        ids: new Set(),
        files: new Set(),
        same: true,
        byEdit: false,
        steps: new Set<string>(),
        itself: new Set(),
        values: new Set(),
      };

/**
 * The pages of the branch nobody has opened yet: the routes of the cards «not viewed» left without
 * a verdict, each once (two files of `/projects/:id` are one page). The foot of the panel says it.
 */
export function unseenPages(
  files: MapFile[],
  view: ReviewView | null,
  configured: readonly string[] = [],
): number {
  // The pages of the config's `routes` nobody opened (`unviewedRoutes`) are branch pages not viewed the same way.
  const pages = new Set<string>(configured);
  // One page is one page: a route that fits the page of a file's card (`/projects/1` of `/projects/:id`) is that page.
  const listed = (p: string) =>
    configured.some((c) => samePage(c, p) || matches(p, pathname(c)) || matches(pathname(c), p));
  for (const f of unseenFiles(files, view)) {
    // After the recheck: requests to send are no page to open.
    if (f.at.group !== "unseen" || f.at.requests) continue;
    // A shared module waits for each of its pages, as its card's «2 of 4 pages open» says.
    const { served } = f.at;
    const left = served?.routes.filter((r) => !served.open.includes(r));
    for (const p of left?.length ? left : [f.at.template ?? f.at.open ?? f.path])
      if (!listed(p)) pages.add(p);
  }
  return pages.size;
}

/**
 * Is the route `route` the page `at`: the same address, a trailing slash aside. A route with no query is the page whatever
 * query the app put on it («/flows» — «/flows?page=1&sort=name»), as the branch map names a page by its path; one with
 * no fragment is the page at any fragment of it.
 */
function opens(at: string, route: string): boolean {
  if (samePage(at, route)) return true;
  const bare = at.split("#")[0] ?? "";
  if (route.includes("#")) return false;
  return route.includes("?") ? samePage(bare, route) : samePage(pathname(bare), route);
}

/**
 * The pages the person listed in the config's `routes` that no version has shown yet, in the config's order
 * (the comparison opens `routes[0]` only, and the edit may be on the ninth). Viewed — a page of the branch map's visits
 * (`reported`, `shown`; of any app), or a page both versions' snapshots showed (`here`: the screen's `visited` — not the
 * address the frames are on their way to, and an empty page too), or a route the app redirected to a viewed page
 * (`redirects`: «/» shown as «/en/app»). The map not built yet — only those pages count.
 */
export function unviewedRoutes(
  routes: readonly string[],
  map: (Pick<BranchMap, "reported" | "shown"> & { files?: readonly unknown[] }) | null,
  here: string | readonly string[],
  redirects: readonly { from: string; to: string }[] = [],
): string[] {
  // One page is where the comparison starts — the default «/» `init` writes, not a list the person made. A branch that
  // changed no file has nothing to show on any page (A/A: «15 pages to look at» over a branch equal to its base).
  if (new Set(routes).size < 2 || map?.files?.length === 0) return [];
  const viewed = [...(map?.reported ?? []), ...(map?.shown ?? [])].map((k) => {
    const i = k.indexOf("␟");
    return i < 0 ? k : k.slice(i + 1);
  });
  viewed.push(...(typeof here === "string" ? [here] : here));
  // A page the app sent a route to, viewed: the route was opened.
  for (const r of redirects) if (viewed.some((v) => opens(v, r.to))) viewed.push(r.from);
  return [...new Set(routes)].filter((r) => !viewed.some((v) => opens(v, r)));
}

/** `unviewedRoutes` of the screen. */
export function useUnviewedRoutes(): string[] {
  const { state } = useCompare();
  const routes = state.view?.routes;
  const map = state.branchmap;
  const { visited, redirects } = state;
  return useMemo(
    () => unviewedRoutes(routes ?? [], map, visited ?? [], redirects ?? []),
    [routes, map, visited, redirects],
  );
}

/** At most this many addresses on a card: the first is «Open …», the rest are chips. */
export const CARD_ADDRESSES = 4;

export interface CardAddresses {
  /** Addresses to open, the first one the card's main button. */
  open: string[];
  /** What the links behind these addresses say («Website», «Mobile app»); empty — none of them is a link. */
  named: string[];
  /** Some address came from a link on the page in front. */
  fromLinks: boolean;
}

/**
 * Where the card of a file nobody has seen can take the person: the address the
 * keeper filled from pages visited, then the links on screen that fit the file's route.
 */
export function cardAddresses(file: MapFile, links: Record<Side, ScreenLink[]>): CardAddresses {
  const at = file.at;
  if (at.group !== "unseen") return { open: [], named: [], fromLinks: false };
  const linked = at.template ? addressesFor(at.template, links) : [];
  const open = [...new Set([...(at.open ? [at.open] : []), ...linked.map((l) => l.path)])].slice(
    0,
    CARD_ADDRESSES,
  );
  const shown = linked.filter((l) => open.includes(l.path));
  return {
    open,
    named: [...new Set(shown.map((l) => l.text).filter(Boolean))],
    fromLinks: shown.length > 0,
  };
}

/**
 * What the decision at the foot rests on: accepted of all, what is left, whether there is anything to
 * send back — a remark, a question, an open objection, or a file that waits for a verdict.
 */
export function decisionOf(view: ReviewView, map: MapFile[], configured: readonly string[] = []) {
  // The review's one count (`countOf`): `recheck` — accepted earlier, not seen since.
  const { accepted, total, left, objections, recheck } = countOf(view, []);
  // Told as changes, a file nobody has seen is a line of the check under them: no reason to send the branch back.
  const waiting = view.readiness.told ? [] : unseenFiles(map, view);
  const files = waiting.length;
  // Those with no block of their own that says what to do: the note at the head of «Off the page» speaks of them.
  const unseen = waiting.filter((f) => fileWait(f.at) === "not-checked");
  const notSeen = unseen.length;
  const pages = unseenPages(map, view, configured);
  const { redo, questions, objected } = toRework(view);
  // A remembered conflict with main is a reason to send the branch back by itself.
  const conflict = view.conflict ?? 0;
  // A comment on the whole branch in this round is something to send back, with nothing else to say.
  const branch = notesOfBranch(view).owed.length;
  // A note taken back once the agent had it: the agent has to hear of it.
  const withdrawn = view.toTell?.length ?? 0;
  const canReturn =
    redo.length + questions.length + objected.length > 0 ||
    files > 0 ||
    conflict > 0 ||
    branch > 0 ||
    withdrawn > 0;
  return {
    accepted,
    total,
    left,
    objections,
    recheck,
    round: view.round,
    files,
    notSeen,
    /** The first of them, named by the note with what to do. */
    firstUnseen: unseen[0] ?? null,
    pages,
    conflict,
    /** The notes to the whole branch of this round (the sheet's «To the whole branch N»). */
    branch,
    /** Notes taken back that the agent has (the sheet's «Withdrawn N»). */
    withdrawn,
    canReturn,
  };
}

/**
 * The two numbers of the «Send back» sheet's switch — «Only comments» and «All items».
 * A comment on the whole branch goes back with the comments (and is counted by `twinfork status` the same way).
 */
export const returnScopeCounts = (comments: number, notes: number, accepted: number) => ({
  comments: comments + notes,
  all: comments + notes + accepted,
});

/** A comment on the whole branch as the panel's block draws it: the remark, its round, and whether it asks. */
export type BranchNote = Omit<BranchNoteRecord, "question"> & { question: boolean };

/**
 * The notes to the whole branch and to its changes — `now`, those of the round on screen; `owed`, those of them the agent has
 * not answered (what «Send back» counts and sends);
 * and `earlier`, those of rounds that already went back (the block folds them). `question`: marked, or ending in «?».
 * `withdrawn`: of the round on screen, taken back by the person — shown struck out, counted nowhere.
 */
export function notesOfBranch(view: ReviewView | null): {
  now: BranchNote[];
  owed: BranchNote[];
  withdrawn: BranchNote[];
  earlier: BranchNote[];
} {
  const all = (view?.branchNotes ?? []).map((n): BranchNote => ({ ...n, question: isQuestion(n) }));
  const rounds = view?.rounds ?? [];
  return {
    now: liveNotes(all, rounds),
    owed: owedNotes(all, rounds),
    withdrawn: all.filter((n) => n.withdrawn && isOfNow(n, rounds)),
    earlier: all.filter((n) => !isOfNow(n, rounds)),
  };
}

/** What the decision rests on, for the screen: `decisionOf` of the review and the branch map; null — no review. */
export function useDecision() {
  const { state } = useCompare();
  const view = useReviewView();
  const { ready } = useCount();
  const configured = useUnviewedRoutes();
  const d = view && decisionOf(view, state.branchmap?.files ?? [], configured);
  if (!d) return d;
  const live = { ...d, ready };
  // On an older commit nothing goes back to the agent — the review is the latest commit's.
  return canDecide(state) ? live : { ...live, canReturn: false };
}

/**
 * Remarks the agent still owes work on, split into things to redo and questions; and the
 * Root causes with open objections — answered or not, each goes back until withdrawn.
 */
export function toRework(view: ReviewView | null): {
  redo: ReviewItem[];
  questions: ReviewItem[];
  objected: ReviewItem[];
} {
  // The agent's debt from one place (`owed`): the adapter's «✎» and `feedback.md` read the same.
  const debts = [...(view?.byId.values() ?? [])].map((i) => ({ i, o: owed(i) }));
  const pick = (f: (o: Owed) => boolean) => debts.filter((d) => f(d.o)).map((d) => d.i);
  return {
    redo: pick((o) => !!o.remark && !isQuestion(o.remark)),
    questions: pick((o) => !!o.remark && isQuestion(o.remark)),
    objected: pick((o) => o.objections.length > 0),
  };
}

/** How many comments «Send» takes: on items, on changes and on the whole branch — an item with a comment and an objection once. */
export function commentsToSend(view: ReviewView): number {
  const { redo, questions, objected } = toRework(view);
  return new Set([...redo, ...questions, ...objected]).size + notesOfBranch(view).owed.length;
}

export const split = (path: string): { dir: string; name: string } => {
  const at = path.lastIndexOf("/");
  const dir = at < 0 ? "" : path.slice(0, at + 1);
  // «apps/web/src/pages/» → «pages/»: the last folder is enough to recognise a file.
  const parts = dir.split("/").filter(Boolean);
  return { dir: parts.length ? `${parts.at(-1)}/` : "", name: path.slice(at + 1) };
};

/** HH:MM of an ISO time, in the person's zone. */
export function clock(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
