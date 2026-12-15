// What the review says about the list and the branch map, in the terms the screen draws:
// a mark and an agent pill per item, the counts of the filter chips and of the footer.
// Pure functions over the compare state.
import { useMemo } from "react";
import { addressesFor, matches, type ScreenLink } from "../../../../branchmap/templates.js";
import type {
  BranchMap,
  FileGroup,
  MapFile,
  RoundCode,
  SeenBy,
  ServedBy,
} from "../../../../branchmap/types.js";
import { neitherAnswers } from "../../../../compare/answering.js";
import { decisionsOf, groupsOf, type Standing } from "../../../../compare/groups.js";
import {
  type Entry,
  isEarlier,
  isElement,
  isLive,
  isOffPage,
  isStateLine,
  pagesOf,
} from "../../../../compare/list.js";
import { playsSteps, type QueueView } from "../../../../compare/replay.js";
import { screenEntries } from "../../../../compare/rows.js";
import { stepCauses } from "../../../../compare/step-cause.js";
import { acceptsOf, type ByEye } from "../../../../review/by-eye.js";
import {
  countsEntry,
  countsItem,
  fileWait,
  fileWaitOf,
  fileWaits,
  noFileWaits,
  rootsOf,
} from "../../../../review/counting.js";
import { saysReadyToMerge } from "../../../../review/list-ready.js";
import {
  acceptOf,
  agentStateOf,
  allOut,
  conversationOf,
  fixOf,
  isQuestion,
  isTaskWords,
  lastRemark,
  liveNotes,
  notesOfRound,
  notTaken,
  type Owed,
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
  Verdict,
} from "../../../../review/types.js";
import { fileUid } from "../../../../review/uid.js";
import { type RoundKind, type RoundSlice, roundSlice, toDecide } from "../../../../round/slice.js";
import { pathname, samePage } from "../../../../text/address.js";
import { OFF_PAGE_NOTE } from "../../../../text/review-words.js";
import type { Side } from "../../../../types.js";
import type { CompareState } from "../model";
import { canDecide, useCompare } from "../model";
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
  return { verdict, question: !!remark && isQuestion(remark), agent: agentStateOf(item) };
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
 * Nobody has decided on it now: never looked at, accepted and changed since, or commented and fixed by the agent since
 * (the comment is the person's again).
 */
export const isOpenMark = (mark: Mark): boolean =>
  mark.verdict === "unseen" || mark.verdict === "changed" || mark.verdict === "fixed";

/** A remark the agent has not fixed, or an open objection to an Effect: what the agent is to answer. */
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

/** `useReviewView` of a review in hand (the keys read it outside a drawing); `code` — the branch map's round. */
export function viewOf(review: CompareState["review"], code?: RoundCode): ReviewView | null {
  if (!review) return null;
  const had = views.get(review);
  if (had && had.code === code) return had.view;
  const byId = new Map(review.review.items.map((i) => [i.id, i]));
  const round = review.review.rounds.at(-1)?.n ?? 1;
  const view: ReviewView = {
    byId,
    readiness: review.readiness,
    round,
    branch: review.review.branch,
    sent: allOut(review.review),
    notTaken: notTaken(review.review),
    toTell: withdrawalsToTell(review.review),
    conflict: review.review.conflict?.files.length ?? 0,
    branchNotes: review.review.branchNotes ?? [],
    slice: roundSlice(byId.values(), round, code),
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
  const mark = markOf(uid ? view?.byId.get(uid) : undefined, view?.round);
  const round = uid ? view?.slice?.kinds.get(uid) : undefined;
  return round ? { ...mark, round } : mark;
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
    const fix = countsItem(i, roots.ids, roots.files) ? fixOf(i) : undefined;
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
  for (const d of decisionsOf(groupsOf(entries), (uid) => held.get(uid) ?? null)) {
    for (const s of ["open", "remark", "accepted"] as const) by[s] -= d.counts[s];
    by[d.standing]++;
  }
  return {
    all: by.open + by.remark + by.accepted,
    unseen: by.open,
    remarks: by.remark,
    accepted: by.accepted,
  };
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

/** One decision «Decide» counts: a group of changes (its key, its members held) or one record (its uid alone). */
export interface DecideUnit {
  id: string;
  members: string[];
}

/**
 * What «Decide»'s chip counts, decision by decision (`listCounts(…).unseen` is its length): the open records, a group of
 * two held members or more folded into one unit — open while a member is open and none is a remark (`decisionsOf`).
 * The «Decide» journal's set (src/compare/decide-log.ts).
 */
export function decideUnits(
  entries: Entry[],
  view: ReviewView | null,
  held: ReadonlyMap<string, Standing> = countedStandings(entries, view),
): DecideUnit[] {
  const out: DecideUnit[] = [];
  const folded = new Set<string>();
  for (const g of groupsOf(entries)) {
    const members = g.members.filter((uid) => held.has(uid));
    if (members.length < 2) continue;
    for (const uid of members) folded.add(uid);
    const stands = members.map((uid) => held.get(uid));
    if (!stands.includes("remark") && stands.includes("open")) out.push({ id: g.key, members });
  }
  for (const [uid, s] of held)
    if (s === "open" && !folded.has(uid)) out.push({ id: uid, members: [uid] });
  return out;
}

/** Every record of the review the count holds, by how it stands (`countsItem`, the one table). */
export function heldBy(view: ReviewView): Map<string, Standing> {
  const items = [...view.byId.values()];
  const roots = rootsOf(items, view.round);
  const held = new Map<string, Standing>();
  for (const i of items)
    if (countsItem(i, roots.ids, roots.files)) held.set(i.id, standingOf(markOf(i)));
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
  /** Not accepted: `total − accepted`. */
  left: number;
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
  /** Of `total` and `accepted`, the files (`Readiness.files`): only files — «Nothing to accept». */
  files: Readiness["files"];
  /** The files accepted by looking, where the comparison did not see the edit (review/by-eye.ts). */
  byEye: ByEye;
  /** The files accepted without viewing — nothing compared them, nobody looked (review/by-eye.ts). */
  blind: string[];
  /** Of `left`, the items under «Earlier states» nobody has said a word on (`Readiness.earlier`). */
  earlier: number;
  /** The «Round N» tab — its round and what it lists (gone ones are told, not counted); absent — round 1. */
  round?: { n: number; count: number };
}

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
      recheck: 0,
      objections: 0,
      standing: "undecided",
      ready: false,
      decided: false,
      unseen,
      remarks,
      notes: 0,
      files: { total: 0, accepted: 0, byWait: noFileWaits(), partPages: 0, unshownLines: 0 },
      byEye: { paths: [], inPart: false },
      blind: [],
      earlier: entries.filter(isEarlier).length,
    };
  }
  const { objections } = view.readiness;
  const standing = mergeStandingOf({ ...screen, readiness: view.readiness });
  // Decisions, not items: a group is one, a step under its element goes with it. The keeper counts them from the
  // review's own subjects, so the sidebar, the CLI and the merge say the same two numbers.
  const { total, accepted, recheck, earlier } = view.readiness.decisions;
  return {
    accepted,
    total,
    left: total - accepted,
    recheck,
    objections,
    standing,
    ready: standing === "ready",
    decided: isDecided(standing),
    unseen: chips.unseen,
    // «Comments 0» at «To the whole branch 2»: this round's notes to the branch are comments too.
    remarks: chips.remarks + notesOfBranch(view).now.length,
    notes: view.readiness.notes,
    files: view.readiness.files,
    ...acceptsOf([...view.byId.values()], view.round),
    earlier,
    ...(view.slice ? { round: { n: view.slice.n, count: roundCount(view.slice) } } : {}),
  };
}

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
export function useCount(): Count {
  const { state } = useCompare();
  const view = useReviewView();
  const over = useSettled();
  const block = useMergeBlock();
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
  const { behind, snapshot } = state.pair ?? {};
  return useMemo(
    () => mergeBlockOf({ remembered, behind, snapshot }),
    [remembered, behind, snapshot],
  );
}

/**
 * The item to go to once `from` is accepted: the next in the screen's order (`on` — the tasks and the app
 * on screen, src/compare/rows.ts) nobody has looked at yet, round to the top; null — every other item has a
 * verdict.
 */
export function nextUnseen(
  entries: Entry[],
  review: CompareState["review"],
  from: string,
  on: Pick<CompareState, "tasks" | "app"> = { tasks: [], app: null },
): string | null {
  const list = screenEntries(entries, on.tasks, on.app);
  const byId = new Map(review?.review.items.map((i) => [i.id, i]));
  const at = list.findIndex((e) => e.uid === from);
  for (let k = 1; k <= list.length; k++) {
    const e = list[(at + k) % list.length];
    if (e && e.uid !== from && isOpenMark(markOf(byId.get(e.uid)))) return e.uid;
  }
  return null;
}

/**
 * What the screen does as it opens: select the first item nobody has looked at of the page in
 * front; with none there, open the page of the first such item of the list — by its address, not
 * by replaying clicks into a dialog — and, `landed` there, select one of its items on screen.
 */
export function openingStep(
  s: Pick<CompareState, "entries" | "review" | "selection" | "path">,
  landed: boolean,
): { select: string } | { open: string } | null {
  // A task the person picked is a choice too.
  if (s.selection) return null;
  const onPages = s.entries.filter((e) => !isOffPage(e) && !isStateLine(e));
  const live = onPages.filter(isLive);
  if (live.length) {
    const uid = nextUnseen(live, s.review, "");
    return uid ? { select: uid } : null;
  }
  if (landed) return null;
  const uid = nextUnseen(onPages, s.review, "");
  const page = onPages.find((e) => e.uid === uid)?.page;
  return page && page !== s.path ? { open: page } : null;
}

type OpeningView = Pick<
  CompareState,
  "entries" | "review" | "selection" | "path" | "status" | "diff" | "requests" | "held"
>;

/** The page the screen opens on, and what plays in the versions meanwhile. */
type OpeningScreen = OpeningView & { scenarios: Pick<QueueView, "active" | "current"> };

/**
 * The page in front is compared and its list stands: the review and the page are there and — on a page with React
 * facts — its requests read (until then an element may still go under a data root; what
 * waits for base's second open too), the list does not hold and no entry waits for its data item. The screen
 * opens on its first item from then (`Opening`), and tells the keeper the round's page was compared (`SeenUpdate.opened`).
 * A page a version did not draw (`not-drawn`) is not compared: the screen stays on it and tells the keeper nothing.
 */
export const pageCompared = (s: OpeningView): boolean =>
  !!s.review && s.status === "ready" && s.diff.state !== "not-drawn" && !comparingNow(s);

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
    | { phase: "wait" }
    | { phase: "landing"; from: string; to: string }
    | { phase: "chosen"; uid: string }
    | null = { phase: "wait" };

  /** What to do now; null — nothing yet, or nothing any more. */
  next(s: OpeningScreen): { select: string } | { open: string } | null {
    // A scenario plays — the agent's, walked on opening (scenarios/autoplay.ts), or the person's: its last step is where
    // the screen stands, the opening is over. The screen's own way to the first item's page is no scenario (`playsSteps`).
    if (playsSteps(s.scenarios)) this.at = null;
    if (this.at?.phase === "chosen") this.follow(this.at.uid, s);
    const at = this.at;
    if (!at || at.phase === "chosen") return null;
    if (!pageCompared(s)) return null;
    if (at.phase === "landing") {
      if (s.path === at.from) return null; // still on the way
      if (s.path !== at.to) {
        this.at = null; // the person went elsewhere
        return null;
      }
    }
    const step = openingStep(s, at.phase === "landing");
    this.at = !step
      ? null
      : "open" in step
        ? { phase: "landing", from: s.path, to: step.open }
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
    if (sel?.kind === "entry" && sel.uid === uid) return;
    const had = s.entries.find((e) => e.uid === uid);
    if (!sel && !had) this.at = { phase: "wait" };
    else if (sel?.kind === "entry" && had && isElement(had) && had.under === sel.uid)
      this.at = { phase: "chosen", uid: sel.uid };
    else this.at = null;
  }
}

/**
 * A file the screen has not shown and that waits for a card of its own: not seen yet (the files
 * «not checked»; the unlinked ones are their own group), or a component drawn there only on hover (`passing`). The table's answer (`fileWait`), not a rule of its own; the rest of those that wait
 * have the blocks of LookFiles.tsx.
 */
export const isNotChecked = (f: MapFile): boolean =>
  fileWait(f.at) === "not-checked" && (f.at.group === "unseen" || f.at.group === "behind-action");

/**
 * The files of a server's page
 * seen by its route with no item of their own — the block «Seen — its page is open» (with an item, under the item).
 */
export const seenByRoute = (files: readonly MapFile[]): MapFile[] =>
  files.filter((f) => f.at.group === "seen" && f.at.by && !f.entries.length);

/** The line under such a file: what route showed it, and how. */
export function seenByLine(by: SeenBy): string {
  if (by.kind === "view") return OFF_PAGE_NOTE.drawnBy(by.route, by.call, by.name);
  if (by.kind === "handler") {
    if (by.outside) return OFF_PAGE_NOTE.allRoutes(by.routes.length + (by.requests?.length ?? 0));
    const parts = [
      by.routes.length ? OFF_PAGE_NOTE.routeOpen(by.routes) : null,
      by.requests?.length ? OFF_PAGE_NOTE.sentInBoth(by.requests) : null,
    ];
    return parts.filter(Boolean).join(" · ");
  }
  if (by.kind === "endpoint") return OFF_PAGE_NOTE.endpointSeen(by.endpoints, by.pages);
  return OFF_PAGE_NOTE.sharedSeen(by.every, by.routes.length);
}

/**
 * What to open for a file not seen — its
 * page's address, else its route, else (an API file) the page known to request its endpoint, else a page that would; null
 * — the map knows no such state (a state of a page opened already).
 */
export function wayToOpen(at: FileGroup): string | null {
  if (at.group === "unseen") {
    const left = at.requests?.endpoints.find((e) => !at.requests?.done.includes(e));
    return at.open ?? at.template ?? (left ? OFF_PAGE_NOTE.pageSending(left) : null);
  }
  if (at.group !== "unlinked" || !at.endpoints?.length) return null;
  return at.open ?? OFF_PAGE_NOTE.pageRequesting(at.endpoints[0] as string);
}

/** A module the handlers use, not every page of it open: «Not checked — used by every page: N of M pages open…». */
/** After the recheck: a server file changed in handlers no page opens by address — «… the edit is in POST /notes …». */
export const requestsLine = (
  r: NonNullable<Extract<FileGroup, { group: "unseen" }>["requests"]>,
): string =>
  r.outside
    ? OFF_PAGE_NOTE.outsideHandlers(r.changed ?? [], r.done.length, r.endpoints.length)
    : OFF_PAGE_NOTE.requestsLeft(
        r.endpoints.filter((e) => !r.done.includes(e)),
        r.done.length,
        r.endpoints.length,
      );

/** `found` — the file gave items on some of them: then «no difference» is not true of those open. */
export const servedLine = (s: ServedBy, found = false): string =>
  OFF_PAGE_NOTE.sharedOpen(s.every, s.open.length, s.routes.length, found);

/** The next page of such a module to open: the keeper's, else a link on screen of a page it waits for; null — by hand. */
export function nextServed(
  at: { open: string | null; template: string | null; served?: ServedBy },
  links: Record<Side, ScreenLink[]>,
): string | null {
  const { served } = at;
  if (at.open || !served?.pages) return at.open;
  const visited = { pages: [], templates: served.pages };
  const left = served.routes.filter((t) => !served.open.includes(t));
  return left.flatMap((t) => addressesFor(t, links, visited).map((l) => l.path))[0] ?? null;
}

/**
 * Loaded on a compared page with nothing differing there, and its lines touch nothing: the quiet
 * block. Only of pages with no item —
 * a file checked on a page that has one (`entries`: the screen's) is checked with that page and not under «Off the page».
 */
export function isQuietFile(f: MapFile, entries: readonly Entry[]): boolean {
  if (f.at.group !== "behind-action" || fileWaits(f.at)) return false;
  const on = new Set(f.at.on);
  return !entries.some(
    (e) =>
      !isOffPage(e) &&
      !isStateLine(e) &&
      (isElement(e) ? pagesOf(e).some((p) => on.has(p.page)) : on.has(e.page)),
  );
}

/**
 * Files of the branch that wait for a verdict of their own (`fileWaits`: not seen, behind an action,
 * no item points to them) and nobody accepted by hand. The foot, the tab's badge and the return sheet
 * count these; so does `feedback.md`.
 */
export function unseenFiles(files: MapFile[], view: ReviewView | null): MapFile[] {
  const roots = rootsOfView(view);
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
    : { ids: new Set(), files: new Set(), same: true };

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

/** Files the branch tab still waits a verdict on (the tab's badge): `unseenFiles`, counted. */
export const openFiles = (files: MapFile[], view: ReviewView | null): number =>
  unseenFiles(files, view).length;

/**
 * What the decision at the foot rests on: accepted of all, what is left, whether there is anything to
 * send back — a remark, a question, an open objection, or a file that waits for a verdict.
 */
export function decisionOf(view: ReviewView, map: MapFile[], configured: readonly string[] = []) {
  // The review's one count (`countOf`): `recheck` — accepted earlier, not seen since.
  const { accepted, total, left, objections, recheck } = countOf(view, []);
  const waiting = unseenFiles(map, view);
  const files = waiting.length;
  // Those with no block of their own that says what to do: the note at the head of «Off the page» speaks of them.
  const unseen = waiting.filter((f) => fileWait(f.at) === "not-checked");
  const notSeen = unseen.length;
  const pages = unseenPages(map, view, configured);
  const { redo, questions, objected } = toRework(view);
  // A remembered conflict with main is a reason to send the branch back by itself.
  const conflict = view.conflict ?? 0;
  // A comment on the whole branch in this round is something to send back, with nothing else to say.
  const branch = notesOfBranch(view).now.length;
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
 * The notes to the whole branch — `now`, those of the round on screen (what «Send back» counts),
 * and `earlier`, those of rounds that already went back (the block folds them). `question`: marked, or ending in «?».
 * `withdrawn`: of the round on screen, taken back by the person — shown struck out, counted nowhere.
 */
export function notesOfBranch(view: ReviewView | null): {
  now: BranchNote[];
  withdrawn: BranchNote[];
  earlier: BranchNote[];
} {
  const all = (view?.branchNotes ?? []).map((n): BranchNote => ({ ...n, question: isQuestion(n) }));
  const ofRound = notesOfRound(all, view?.round ?? 1);
  return {
    now: liveNotes(all, view?.round ?? 1),
    withdrawn: ofRound.filter((n) => n.withdrawn),
    earlier: all.filter((n) => n.round < (view?.round ?? 1)),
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
