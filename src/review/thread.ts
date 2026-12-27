// What a review item's thread means: the verdict, the agent's debt, two threads as one. Pure: the
// store, the routes, `feedback.md` and `twinfork reply` all read a conversation the same way. Two copies of a review
// become one in review/join.ts (`mergeReviews`): joining a copy joins its items too.

import { countsItem, seenOnPage } from "./counting.js";
import { isAnswered, liveNotes, owedNotes, sentIn } from "./notes.js";
import { contradicted, wasBlind } from "./pile-rule.js";
import { acceptHolds, type Part, partsOf } from "./signature.js";
import type {
  AgentReply,
  AgentState,
  BranchNote,
  EffectAddress,
  EffectRef,
  Message,
  ObjectionState,
  PersonObjection,
  PersonRemark,
  PersonVerdict,
  ReviewFile,
  ReviewItem,
  Verdict,
} from "./types.js";

/**
 * An accept no longer holds: the item was seen in a later round than the accept, and as something
 * else. Within the round of the accept the code is the same — a redraw is not a change. An edit's accept stands on its
 * own lines alone: another result on its screen, the same lines, came from another change — the
 * person is not asked to accept the same thing twice. One given with «Nothing differs» stands on its proof: a difference found
 * since, in its own round too, says it was not so.
 */
const changedSince = (item: ReviewItem, accept: PersonVerdict): boolean => {
  const s = item.subject;
  if (accept.proof && s.kind === "edit" && contradicted(s)) return true;
  if (accept.sig === undefined) return false;
  if (s.kind === "edit") return item.seenIn > accept.round && !acceptHolds(accept.sig, s);
  return (item.seenIn > accept.round || onPages(s)) && !acceptHolds(accept.sig, s, accept.vals);
};

/** An accept of one change inside no longer holds — the same rule over the part's own content. */
const partChanged = (item: ReviewItem, accept: PersonVerdict, part: Part): boolean =>
  accept.sig !== undefined &&
  (item.seenIn > accept.round || onPages(item.subject)) &&
  accept.sig !== part.content;

/**
 * An element seen on more than one page. A page with a result its accept did not see
 * opens it at once — another page is no redraw of the one accepted (the round's grace is for redraws).
 */
const onPages = (s: ReviewItem["subject"]): boolean => "on" in s && (s.on?.length ?? 0) > 1;

/**
 * An accept or its undoing of one change inside the item (`part`, a row of the lens) — not a word on
 * the item as a whole. The item's verdict reads such marks only through its changes inside (`partMark`, `decided`).
 */
export const isWhole = (m: Message): boolean => !("part" in m) || m.part === undefined;

/**
 * The item's conversation — its thread without the marks on its changes inside. The
 * one filter at the border: the thread on the card, «has a conversation», the history of `feedback.md` read it, so a
 * mark on a part is never read as «you accepted» the item.
 */
export const conversationOf = (item: ReviewItem): Message[] => item.thread.filter(isWhole);

/** The person's last word on the item as a whole (remark, accept, unaccept): its verdict and where in the thread. */
function wholeWord(item: ReviewItem): { verdict: Verdict; at: number; accept?: PersonVerdict } {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from !== "person" || !isWhole(m)) continue;
    if (m.type === "remark") return { verdict: "remark", at: i };
    // An earlier Twinfork took it with nothing shown: it is worth «read» (piles.ts), it accepts nothing.
    if (m.type === "accept" && wasBlind(m, item.subject)) return { verdict: "unseen", at: i };
    if (m.type === "accept")
      return { verdict: changedSince(item, m) ? "changed" : "accepted", at: i, accept: m };
    if (m.type === "unaccept") return { verdict: "unseen", at: i };
    // An objection to an Effect, or its withdrawal, is not a word on the root itself.
  }
  return { verdict: "unseen", at: -1 };
}

/** Where a change inside stands — accepted, accepted and changed since, or not accepted. */
export type PartVerdict = "accepted" | "changed" | "unseen";

interface PartMark {
  verdict: PartVerdict;
  /** The message that decided it (its index in the thread; -1 — none) — an accept of it or of the item. */
  at: number;
  accept?: PersonVerdict;
}

/**
 * What decides a change inside — the last accept or unaccept of it or of the whole item. «✓ Accept» of the
 * item is an accept of every change inside (one word, no `part`); its «Undo accept» takes them all back. A remark on
 * the item does not take a change's accept back («Save comment» once dropped every tick he had put): the
 * ticks are his decisions on the changes. The remark stays the item's debt in `decided`, which accepts the element only
 * when every change's deciding mark is later than the last remark.
 */
function partMark(item: ReviewItem, part: Part): PartMark {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from !== "person" || (m.type !== "accept" && m.type !== "unaccept")) continue;
    const whole = isWhole(m);
    if (!whole && m.part !== part.id) continue;
    if (m.type === "unaccept") return { verdict: "unseen", at: i };
    const changed = whole ? changedSince(item, m) : partChanged(item, m, part);
    return { verdict: changed ? "changed" : "accepted", at: i, accept: m };
  }
  return { verdict: "unseen", at: -1 };
}

/** Each change inside the item (`partsOf`, the diff item it keeps) and where it stands; empty — none. */
export function partMarks(item: ReviewItem): Map<string, PartVerdict> {
  return new Map(partsOf(item.subject).map((p) => [p.id, partMark(item, p).verdict]));
}

/**
 * The marks that decide the changes inside now — accepts of a part, not of the item (its own
 * is `lastAccept`): what a join of two pages signs anew (review/join.ts).
 */
export function partAccepts(item: ReviewItem): PersonVerdict[] {
  return partsOf(item.subject).flatMap((p) => {
    const a = partMark(item, p).accept;
    return a && !isWhole(a) ? [a] : [];
  });
}

/**
 * The item's verdict and the accept it stands on. An element with changes inside is
 * accepted once every one of them is — by a mark on it or by the item's own accept —, unless a word on the whole item
 * came after the last of those marks. A mark on a part after the item's last word leaves it open: «changed» when an
 * accepted part changed since, else unseen (a remark stays the remark: what the agent owes is not taken back).
 */
function decided(item: ReviewItem): { verdict: Verdict; accept?: PersonVerdict } {
  const said = spoken(item);
  return said.verdict === "remark" && fixedRemark(item) ? { verdict: "fixed" } : said;
}

/**
 * The person's last remark, when the agent's latest answer to it is «done» — the agent says it changed
 * the code, so the comment is the person's again (`fixed`). Not a task's own words (round 0): a task the agent did was
 * never decided, it is open as it was. Undefined — no such remark.
 */
function fixedRemark(item: ReviewItem): Fix | undefined {
  const remark = lastRemark(item);
  if (!remark || isTaskWords(item, remark)) return undefined;
  const done = lastAnswer(item, remark.id);
  return done?.type === "done" ? { remark, done } : undefined;
}

/** `decided` before the agent's answer is read: what the person's own words say. */
function spoken(item: ReviewItem): { verdict: Verdict; accept?: PersonVerdict } {
  const whole = wholeWord(item);
  const parts = partsOf(item.subject);
  if (!parts.length) return whole;
  const marks = parts.map((p) => partMark(item, p));
  const last = marks.reduce((a, m) => (m.at > a.at ? m : a));
  const debt = lastRemarkAt(item);
  if (marks.every((m) => m.verdict === "accepted" && m.at > debt) && last.at >= whole.at)
    return { verdict: "accepted", accept: last.accept };
  if (whole.at > lastPartWord(item) || whole.verdict === "remark") return whole;
  const changed = marks.find((m) => m.verdict === "changed");
  return changed ? { verdict: "changed", accept: changed.accept } : { verdict: "unseen" };
}

/** The index of the person's last remark (a question is one) in the thread; -1 — none. */
function lastRemarkAt(item: ReviewItem): number {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "person" && m.type === "remark") return i;
  }
  return -1;
}

/** The index of the person's last mark on a change inside; -1 — none. */
function lastPartWord(item: ReviewItem): number {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "person" && !isWhole(m)) return i;
  }
  return -1;
}

/**
 * What the person decided: the last of remark / accept / unaccept wins; nothing — unseen. An
 * accept of something that changed since is `changed` (open again); a remark the agent answered «done» is `fixed` (open
 * again). An element with changes inside: accepted when all of them are (`decided`).
 */
export const verdictOf = (item: ReviewItem): Verdict => decided(item).verdict;

/** Nobody has decided on it now: never looked at, changed since it was accepted, or fixed since it was commented on. */
export const isOpenVerdict = (v: Verdict): boolean =>
  v === "unseen" || v === "changed" || v === "fixed";

/** The fix to check: the remark and the agent's «done» on it, while the item is `fixed`; undefined — not fixed. */
export interface Fix {
  remark: PersonRemark;
  done: AgentReply;
}

/** The item's fix to check (`fixed`): what the person said and what the agent answered. */
export function fixOf(item: ReviewItem): Fix | undefined {
  // The cheap test first: most items have no remark answered «done».
  const fix = fixedRemark(item);
  return fix && spoken(item).verdict === "remark" ? fix : undefined;
}

/**
 * The accept the item's verdict stands on — accepted, or accepted and changed since: its own, or the last
 * mark on a change inside that made it accepted, or one that changed since. Undefined — none.
 */
export const acceptOf = (item: ReviewItem): PersonVerdict | undefined => decided(item).accept;

/** The person's latest accept, whatever happened after it: what was accepted and in which round. */
export function lastAccept(item: ReviewItem): PersonVerdict | undefined {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "person" && m.type === "accept" && isWhole(m)) return m;
  }
}

/** The person's latest remark, whatever happened after it (an accept does not erase it). */
export function lastRemark(item: ReviewItem): PersonRemark | undefined {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "person" && m.type === "remark") return m;
  }
}

/**
 * The remark is a task's words as the import wrote them (round 0) — the task itself, not the person's
 * word on what the branch did. One rule for the panel's mark, `feedback.md` and the task's text.
 */
export const isTaskWords = (item: ReviewItem, m: PersonRemark | null | undefined): boolean =>
  item.subject.kind === "task" && m?.round === 0;

/**
 * The remark that holds a task's words as last imported — its last remark of round 0 (an import with new
 * words adds one; later rounds are the person's own). One rule for the screen and the import.
 */
function lastImported(item: ReviewItem): PersonRemark | undefined {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "person" && m.type === "remark" && isTaskWords(item, m)) return m;
  }
  return undefined;
}

/** A task's words as last imported; undefined — none (not a task, or no remark of round 0). */
export const importedWords = (item: ReviewItem): string | undefined => lastImported(item)?.text;

/** A task's words — as last imported, else its subject's clipped text. */
export const taskText = (item: ReviewItem): string => importedWords(item) ?? item.subject.detail;

/** The agent's latest reply to a remark or an objection; undefined — none. */
function lastAnswer(item: ReviewItem, id: string): AgentReply | undefined {
  for (let i = item.thread.length - 1; i >= 0; i--) {
    const m = item.thread[i];
    if (m?.from === "agent" && m.re === id) return m;
  }
}

/** Where a remark or an objection stands with the agent: its latest reply, else waiting. */
const answerTo = (item: ReviewItem, id: string): AgentState =>
  lastAnswer(item, id)?.type ?? "waiting";

/** Where the last remark stands with the agent; null — there is no remark. */
export function agentStateOf(item: ReviewItem): AgentState | null {
  const remark = lastRemark(item);
  return remark ? answerTo(item, remark.id) : null;
}

/**
 * The same Effect: one folded item, or one echo on a page — by its anchor keys when both have
 * them (a label may be renamed by the branch), else by its label.
 */
export function sameEffect(a: EffectRef, b: EffectRef): boolean {
  if (a.item || b.item) return a.item === b.item;
  if (a.page !== b.page) return false;
  if (a.keys.length && b.keys.length) return a.keys.some((k) => b.keys.includes(k));
  return a.label === b.label;
}

/** Every objection to an Effect of this root, oldest first, with where it stands. */
export function objectionsOf(item: ReviewItem): ObjectionState[] {
  const withdrawn = new Set<string>();
  for (const m of item.thread)
    if (m.from === "person" && m.type === "withdraw") withdrawn.add(m.re);
  return item.thread
    .filter((m): m is PersonObjection => m.from === "person" && m.type === "objection")
    .map((o) => ({ objection: o, agent: answerTo(item, o.id), open: !withdrawn.has(o.id) }));
}

/** The objections the person has not withdrawn, with where each stands. */
export const openObjectionStates = (item: ReviewItem): ObjectionState[] =>
  objectionsOf(item).filter((s) => s.open);

/** The objections the person has not withdrawn: each holds the branch not ready. */
export const openObjections = (item: ReviewItem): PersonObjection[] =>
  openObjectionStates(item).map((s) => s.objection);

/**
 * The open objection to the Effect at this address — a folded item by its id, an echo by
 * its page and keys (its label without them) — with where it stands; none — undefined.
 */
export function objectionAt(item: ReviewItem, at: EffectAddress): ObjectionState | undefined {
  const ref = { page: at.page ?? "", label: at.label ?? "", keys: at.keys ?? [], item: at.item };
  return openObjectionStates(item).find((o) => sameEffect(o.objection.effect, ref));
}

/**
 * What an objection is called after `twinfork reply … --effect`: its Effect's label, or its id when
 * another open objection of the root has the same label (VAT on two pages).
 */
export function effectArg(item: ReviewItem, objection: PersonObjection): string {
  const label = objection.effect.label;
  const same = openObjections(item).filter((o) => o.effect.label === label);
  return same.length > 1 || !label ? objection.id : label;
}

/**
 * The Effect an objection is about, as the root has it — one of its echo on screen (by
 * page and anchor keys, or by label when the address has no keys), or a folded item under it.
 * Pure: the store and the screen's fixtures find it the same way; a string — why there is none.
 */
export function effectAt(
  review: ReviewFile,
  root: ReviewItem,
  at: EffectAddress,
): EffectRef | string {
  const s = root.subject;
  if (s.kind !== "data") return "Objections are only for Effects of a Root cause";
  if (at.item) {
    const folded = review.items.find((i) => i.id === at.item)?.subject;
    if (!folded || folded.kind === "file" || !("under" in folded) || folded.under !== root.id) {
      return `“${at.item}” is not an Effect of this Root cause`;
    }
    return { page: folded.page, label: folded.label, keys: [], item: folded.uid };
  }
  const keys = at.keys ?? [];
  const wanted: EffectRef = { page: at.page ?? "", label: at.label ?? "", keys };
  const echo = s.root.echo.find((e) => sameEffect(e, wanted));
  if (!echo) return `The Root cause has no such Effect: ${at.label ?? keys.join(", ")}`;
  return { page: echo.page, label: echo.label, keys: [...echo.keys], value: { ...echo.value } };
}

/** The agent has not finished its answer: none yet, or only «taken». */
const unfinished = (state: AgentState | null): boolean => state === "waiting" || state === "taken";

/** What the agent owes on one item: what goes back to it with the next return. */
export interface Owed {
  /** The person's remark (the last word on the item) the agent has not finished; done and answered ones are not repeated. */
  remark?: PersonRemark;
  /**
   * Every objection to an Effect the person has not withdrawn, with where it stands — an answered one
   * too: the person did not take the answer, so it goes back (the agent sees the answer was not taken).
   */
  objections: ObjectionState[];
}

/**
 * The agent's debt on an item, in one place: `feedback.md` (what goes back) and the adapters' «✎»
 * (`unanswered`) read it. A new kind of debt is one more field here, not a rule in each reader.
 */
export function owed(item: ReviewItem): Owed {
  const remark = verdictOf(item) === "remark" ? lastRemark(item) : undefined;
  const objections = openObjectionStates(item);
  return remark && unfinished(answerTo(item, remark.id)) ? { remark, objections } : { objections };
}

/**
 * How many answers the agent has yet to give on an item: its open remark and each open objection it
 * has not answered. An answered objection the person keeps open waits for the person, as an
 * answered remark does — until the next return sends it back.
 */
export const unanswered = (item: ReviewItem): number => {
  const k = unansweredKinds(item);
  return k.remarks + k.objections;
};

/** `unanswered`, told apart: the open remark (0 or 1) and the objections the agent has not answered. */
export function unansweredKinds(item: ReviewItem): { remarks: number; objections: number } {
  const o = owed(item);
  return {
    remarks: o.remark ? 1 : 0,
    objections: o.objections.filter((s) => unfinished(s.agent)).length,
  };
}

/** The agent still owes an answer to a remark (done and answered ones are not repeated). */
export const needsWork = (item: ReviewItem): boolean => !!owed(item).remark;

/**
 * Whether an item counts for readiness: what the one table says (./counting.ts) — an element under a data root,
 * «not mirrored» and «not compared» do not; a file only when it is not judged through its entries.
 */
export const counts = countsItem;

/** The going round of a review; 0 before the first. */
export const roundOf = (review: ReviewFile): number => review.rounds.at(-1)?.n ?? 0;

/**
 * Accepted in an earlier round, and `round` has not seen it — its page was not opened: it stays accepted, but holds the branch not ready until its page is opened. Only what a
 * page shows (`seenOnPage`). One a visit found no longer differing (`gone`) is not: opening its page shows nothing
 * new to the list, so no mark could ever go (it comes back to the list, and is seen, if it differs again).
 */
export function uncheckedIn(item: ReviewItem, round: number): boolean {
  if (!seenOnPage(item.subject.kind) || item.gone !== undefined) return false;
  const { verdict, accept } = decided(item);
  if (verdict !== "accepted") return false;
  return !!accept && accept.round < round && seenRound(item) < round;
}

/**
 * The round an item was last seen in on all its pages — an element on several pages
 * is seen when each of them is (`PageResult.seenIn`; a page without it — the item's round), any other by its own.
 */
function seenRound(item: ReviewItem): number {
  const on = "on" in item.subject ? item.subject.on : undefined;
  if (!on || on.length < 2) return item.seenIn;
  return Math.min(...on.map((p) => p.seenIn ?? item.seenIn));
}

const byTime = (a: Message, b: Message) =>
  a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Union of two threads by message id (`a` wins on a clash), oldest first. */
export function mergeThreads<M extends Message>(a: readonly M[], b: readonly M[]): M[] {
  const byId = new Map<string, M>();
  for (const m of [...a, ...b]) if (!byId.has(m.id)) byId.set(m.id, m);
  return [...byId.values()].sort(byTime);
}

/**
 * The open objections to what follows a number, by the edit the number comes from: they stand on the difference they were made
 * at, and hold its edit. `ids` — the edits still there (`Roots.ids`).
 */
export function objectionsByEdit(
  items: readonly ReviewItem[],
  ids: ReadonlySet<string>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) {
    const to = i.edits?.find((e) => ids.has(e));
    const n = to === undefined ? 0 : openObjections(i).length;
    if (to !== undefined && n) out.set(to, (out.get(to) ?? 0) + n);
  }
  return out;
}

/**
 * The id an item lives on as now — its own, or, joined into another (`ReviewFile.joined`), that one's.
 * Every reader of an item by an id from outside (the agent's reply, a copy of the review) asks here. An id that
 * has an item of its own is that item, whatever `joined` says — a redirect is read only for an id
 * no item has (`joined` holds no live id: review/join.ts).
 */
export function liveId(review: Pick<ReviewFile, "joined" | "items">, id: string): string {
  let at = id;
  for (let k = 0; k < 16; k++) {
    if (review.items.some((i) => i.id === at)) return at;
    const next = review.joined?.[at];
    if (next === undefined || next === at) break;
    at = next;
  }
  return at;
}

/**
 * The comments on the whole branch and on its changes the agent is owed — those of the going round it has not answered and the
 * person did not take back, questions too. `twinfork status` and the status line add them to the comments of the items; the
 * «Send back» sheet counts the same notes (`notesOfBranch`, the portal).
 */
export const branchCommentsOwed = (review: ReviewFile): number =>
  owedNotes(review.branchNotes, review.rounds).length;

/**
 * Whether what was said at `at` is with the agent: the going round was last returned after it. One rule for a comment taken
 * back and for the end card. A round returned before returns were stamped counts as not returned.
 */
export const isOut = (review: Pick<ReviewFile, "rounds">, at: string): boolean => {
  const returned = review.rounds.at(-1)?.returnedAt;
  return returned !== undefined && at <= returned;
};

/**
 * Something of the person's went to the agent with the going round and waits for its answer («taken» is not one yet): a comment
 * on an item or on the branch, an objection.
 */
export const sentAndOwed = (
  review: Pick<ReviewFile, "rounds" | "items" | "branchNotes">,
): boolean =>
  owedNotes(review.branchNotes, review.rounds).some((n) => isOut(review, n.at)) ||
  review.items.some((i) => {
    const { remark, objections } = owed(i);
    return (
      (!!remark && isOut(review, remark.at)) ||
      objections.some((o) => unfinished(o.agent) && isOut(review, o.objection.at))
    );
  });

/**
 * How many comments the agent has of the going round, and how many of them it has answered: the notes on the branch and its
 * changes, and the items spoken on — one with a comment and an objection once, as «Send N comments» counts them. An answer of
 * an earlier round is not of this one's.
 */
export function sentNow(review: Pick<ReviewFile, "rounds" | "items" | "branchNotes">): {
  sent: number;
  answered: number;
} {
  const now = review.rounds.at(-1)?.n;
  const notes = liveNotes(review.branchNotes, review.rounds).filter(
    (n) => sentIn(n, review.rounds) !== undefined,
  );
  /** On each item: is what went answered, message by message. */
  const items = review.items
    .map((item) => {
      const verdict = verdictOf(item);
      const remark = verdict === "remark" || verdict === "fixed" ? lastRemark(item) : undefined;
      const said = [...(remark ? [remark] : []), ...openObjections(item)];
      return said.flatMap((m) => {
        if (!isOut(review, m.at)) return [];
        const answer = lastAnswer(item, m.id);
        const last = !unfinished(answer?.type ?? "waiting");
        return last && answer?.round !== now ? [] : [last];
      });
    })
    .filter((of) => of.length > 0);
  return {
    sent: notes.length + items.length,
    answered: notes.filter(isAnswered).length + items.filter((of) => of.every(Boolean)).length,
  };
}

/** The last return of these rounds; "" — none. */
const lastReturn = (rounds: ReviewFile["rounds"]): string =>
  rounds.reduce((t, r) => (r.returnedAt !== undefined && r.returnedAt > t ? r.returnedAt : t), "");

/** Taken back — by «Withdraw», or by an accept of the change it is on (`settleNotes`) — once the agent had it. */
const withdrawnAfter = (review: Pick<ReviewFile, "branchNotes">, at: string): BranchNote[] =>
  (review.branchNotes ?? []).filter((n) => {
    const back = n.withdrawn ?? n.accepted;
    return back?.sent && back.at > at;
  });

/** The notes the agent had and the person took back since the last return: the next one tells it. */
export const withdrawalsToTell = (
  review: Pick<ReviewFile, "rounds" | "branchNotes">,
): BranchNote[] => withdrawnAfter(review, lastReturn(review.rounds));

/**
 * The same as `feedback.md` says it: every return of the round writes the file anew, so what one of them told is told again
 * until the agent's commit opens the next round — it may not have read the file in between.
 */
export const withdrawalsToSay = (
  review: Pick<ReviewFile, "rounds" | "branchNotes">,
): BranchNote[] => withdrawnAfter(review, lastReturn(review.rounds.slice(0, -1)));

/**
 * The going round went back to the agent (`allOut`) and nothing of the agent is in the review
 * since: no reply, no «taken» mark after the return. The portal does not ask who listens — it only knows the agent has not
 * said it has the comments. The agent's commit opens the next round, and the round is no longer out.
 */
export function notTaken(
  review: Pick<ReviewFile, "rounds" | "items" | "branchNotes" | "conflict">,
): boolean {
  const returned = review.rounds.at(-1)?.returnedAt;
  if (returned === undefined || !allOut(review)) return false;
  const heard = (words: readonly Message[] | undefined): boolean =>
    !!words?.some((m) => m.from === "agent" && m.at > returned);
  return (
    !review.items.some((i) => heard(i.thread)) && !review.branchNotes?.some((n) => heard(n.answers))
  );
}

/**
 * Everything the person has to say to the agent is out and waits for it: every remark, objection and comment on the branch of
 * the going round, a comment taken back, a conflict the merge met. Said after the last return, or answered by the agent and
 * kept by the person (an objection: it goes with the next return) — not out.
 */
export function allOut(
  review: Pick<ReviewFile, "rounds" | "items" | "branchNotes" | "conflict">,
): boolean {
  const round = review.rounds.at(-1);
  if (round?.returnedAt === undefined) return false;
  if (review.conflict && !isOut(review, review.conflict.at)) return false;
  if (withdrawalsToTell(review).length) return false;
  const notes = owedNotes(review.branchNotes, review.rounds);
  return (
    notes.every((n) => isOut(review, n.at)) &&
    review.items.every((i) => {
      const { remark, objections } = owed(i);
      return (
        (!remark || isOut(review, remark.at)) &&
        objections.every((o) => unfinished(o.agent) && isOut(review, o.objection.at))
      );
    })
  );
}
