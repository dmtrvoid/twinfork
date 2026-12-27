// Two review items that are one change in the
// code — the same element of the same code changed the same way, found on two pages — become one, its pages inside.
// One step for every place that finds out: the migration of a version-1 file (one item per page then), the list on
// screen that sees the code of the element only once the page's React facts come (`SeenUpdate.moved`), and a copy of
// the review that still has the old item (the branch's file, the agent's reply — `ReviewFile.joined`). Nothing said is
// lost: the threads are one; what the person accepted on every page is accepted over all of them. Two copies of a
// review become one here too (`mergeReviews`): a copy's joins are made in the other by the same step. Pure.
//
// What `joined` promises: an id it leads elsewhere has no live item. A join with nothing to
// join writes nothing; an id found again as an item of its own (`ReviewStore.see`) leads to itself (`lift`); a redirect
// is read only for an id no item has (thread.ts `liveId`).
import type { ElementEntry } from "../compare/list.js";
import { isElement, joinPages, pagesOf } from "../compare/one-change.js";
import { mergedChanges, mergedReads } from "./changes.js";
import { fromBranch } from "./checked.js";
import { isLive, notesFromBranch } from "./notes.js";
import { partsOf, signatureOf } from "./signature.js";
import { isEntry } from "./subject.js";
import { lastAccept, liveId, mergeThreads, partAccepts, verdictOf } from "./thread.js";
import {
  type BranchNote,
  type Message,
  REVIEW_VERSION,
  type ReviewFile,
  type ReviewItem,
  type Round,
} from "./types.js";

/** Joined, the item was first seen when the earlier of the two was, and changed when the later of them did. */
function roundMarks(into: ReviewItem, from: ReviewItem): Pick<ReviewItem, "firstIn" | "changedIn"> {
  const firsts = [into.firstIn, from.firstIn].filter((n) => n !== undefined);
  const changes = [into.changedIn, from.changedIn].filter((n) => n !== undefined);
  return {
    ...(firsts.length ? { firstIn: Math.min(...firsts) } : {}),
    ...(changes.length ? { changedIn: Math.max(...changes) } : {}),
  };
}

/**
 * `from` joined into `into`: its pages, its thread (a union by message id, oldest first), its files; seen in the later
 * round of the two; gone only if both are. Each accepted (page by page, each as it showed there) — the item over all
 * its pages is: its last accept now stands on all of them. Else the accepts keep what they stood on: a page whose
 * result no accept saw opens the item (review/thread.ts `changedSince`).
 */
export function joinItems(into: ReviewItem, from: ReviewItem): ReviewItem {
  const a = into.subject;
  const b = from.subject;
  const subject =
    isEntry(a) && isElement(a) && isEntry(b) && isElement(b)
      ? { ...a, on: joinPages(seenPages(a, into.seenIn), seenPages(b, from.seenIn)) }
      : a;
  const gone =
    into.gone !== undefined && from.gone !== undefined ? Math.max(into.gone, from.gone) : undefined;
  const { gone: _g, ...rest } = into;
  const joined: ReviewItem = {
    ...rest,
    subject,
    files: [...new Set([...into.files, ...from.files])],
    seenIn: Math.max(into.seenIn, from.seenIn),
    thread: mergeThreads(into.thread, from.thread),
    ...(gone !== undefined ? { gone } : {}),
    ...roundMarks(into, from),
  };
  const both = verdictOf(into) === "accepted" && verdictOf(from) === "accepted";
  return both ? resigned(joined) : joined;
}

/**
 * An item's pages, each with the round it was seen in — a page without one, its item's
 * (`seenIn`): joined, the page keeps the round its own item had, not the later of the two.
 */
const seenPages = (e: ElementEntry, seenIn: number): ElementEntry => ({
  ...e,
  on: pagesOf(e).map((p) => ({ ...p, seenIn: p.seenIn ?? seenIn })),
});

/**
 * The item's last accept signed with what it is now: it was accepted on each page it holds.
 * So is the mark that decides each change inside — an element accepted part by part on each page.
 */
function resigned(item: ReviewItem): ReviewItem {
  const last = lastAccept(item);
  const sig = signatureOf(item.subject);
  const parts = new Map(partsOf(item.subject).map((p) => [p.id, p.content]));
  const marks = new Set<Message>(partAccepts(item));
  const thread = item.thread.map((m) => {
    if (m === last && last.sig) return { ...last, sig };
    if (marks.has(m) && m.type === "accept" && m.part) return { ...m, sig: parts.get(m.part) };
    return m;
  });
  return { ...item, thread };
}

/**
 * An objection to a folded item (a data Effect by its review item id) names the item it is now — `from` joined
 * `into`: the screen names the Effect by the live item, and the same objection is found by it.
 */
function followEffects(item: ReviewItem, from: string, into: string): ReviewItem {
  const about = (m: ReviewItem["thread"][number]) =>
    m.type === "objection" && m.effect.item === from;
  if (!item.thread.some(about)) return item;
  return {
    ...item,
    thread: item.thread.map((m) =>
      m.type === "objection" && about(m) ? { ...m, effect: { ...m.effect, item: into } } : m,
    ),
  };
}

/**
 * The review with item `from` joined into `into` (`joinItems`), and `joined` saying so. `into` missing: `from` becomes
 * `into` (the list found it under its new id first). `from` missing — nothing to join: the review as it is, no record
 * (`joined` names only ids that were items).
 */
export function joinInto(review: ReviewFile, from: string, into: string): ReviewFile {
  const target = liveId(review, into);
  if (from === target) return review;
  const b = review.items.find((i) => i.id === from);
  if (!b) return review;
  const a = review.items.find((i) => i.id === target);
  const joined = { ...(review.joined ?? {}), [from]: target };
  for (const [k, v] of Object.entries(joined)) if (v === from) joined[k] = target;
  const one = a ? joinItems(a, b) : { ...b, id: target, subject: { ...b.subject, uid: target } };
  const items = (
    a
      ? review.items.flatMap((i) => (i === b ? [] : i === a ? [one] : [i]))
      : review.items.map((i) => (i === b ? one : i))
  ).map((i) => followEffects(i, from, target));
  return { ...review, items, joined };
}

/**
 * Ids the list found again as items of their own (an upsert) — each leads to itself now, not to the item it once
 * joined: a copy of the review made before (the branch's file of a return) still says it joined, and the merge reads
 * this one's word on an id first (`mergeReviews`).
 */
export function lift(review: ReviewFile, ids: Iterable<string>): ReviewFile {
  const joined = { ...(review.joined ?? {}) };
  let changed = false;
  for (const id of ids) {
    const to = joined[id];
    if (to !== undefined && to !== id) {
      joined[id] = id;
      changed = true;
    }
  }
  return changed ? { ...review, joined } : review;
}

/**
 * The subject of a task both copies have: the task as the branch's
 * file has it — `theirs`, where the import writes, even when it changed nothing of the words — with mine's link to
 * the changes (the screen made it), else theirs. No timestamps. Not a task: mine.
 */
function mergedSubject(mine: ReviewItem, theirs: ReviewItem): ReviewItem["subject"] {
  const a = mine.subject;
  const b = theirs.subject;
  if (a.kind !== "task" || b.kind !== "task") return a;
  const { link: _, ...task } = b;
  const link = a.link ?? b.link;
  return link ? { ...task, link } : task;
}

/**
 * Rounds by n: the first copy's, with either copy's stamp «up at». The stamps of a checked round
 * (compared, opened — review/checked.ts) and of a return are the first copy's only, the keeper's own: the other copy is the
 * branch's file, which the agent writes.
 */
function mergeRounds(a: Round[], b: Round[]): Round[] {
  const byN = new Map<number, Round>();
  for (const r of [...a, ...b.map(fromBranch)]) {
    const have = byN.get(r.n);
    if (!have) byN.set(r.n, r);
    else {
      const readyAt = have.readyAt ?? r.readyAt;
      byN.set(r.n, {
        ...have,
        ...(readyAt ? { readyAt } : {}),
      });
    }
  }
  return [...byN.values()].sort((x, y) => x.n - y.n);
}

/**
 * The review you have and the one from the branch (its file at the tip, or the agent's copy):
 * items by id, threads by message id. What is in both comes from `mine`, except the thread and
 * the rounds that are joined, and a task's subject, which is the branch's (`mergedSubject`). An
 * item only the other side has comes in only with a word on it:
 * without one it is an old copy of an item `mine` has let go (a file that left the diff, a stale
 * entry) — the agent never adds items. Deterministic and never drops a message.
 *
 * What either copy joined (one change in the code) is joined in `mine` by the same step (`joinInto`) —
 * an item left behind would count and could not be accepted; `mine`'s word on an id wins (an id it found again as an
 * item of its own leads to itself: `lift`). The other copy's items are read by the ids they live on as now.
 */
/**
 * The comments of no item of both copies, by id; the field only when there are any. A note both
 * have is `mine`, its withdrawal too: the branch's file, which the agent writes, takes nothing back for the person. Its
 * answers are of both: that is where the agent writes them. An accept of its change made in one of them settles it,
 * unless the other has taken that accept back.
 */
function mergedNotes(mine: ReviewFile, theirs: ReviewFile): Pick<ReviewFile, "branchNotes"> {
  const notes = mergeThreads(mine.branchNotes ?? [], notesFromBranch(theirs.branchNotes ?? []));
  const said = new Map(theirs.branchNotes?.map((n) => [n.id, n]));
  /** `accepted` settled the comment; the copy where it stands (`n`) took that accept back since. */
  const undoneIn = (copy: ReviewFile, n: BranchNote | undefined, accepted: { at: string }) =>
    !!n &&
    isLive(n) &&
    !!copy.changes?.some((w) => w.key === n.reason && w.type === "unaccept" && w.at > accepted.at);
  const joined = (n: BranchNote): BranchNote => {
    const their = said.get(n.id);
    const answers = mergeThreads(n.answers ?? [], their?.answers ?? []);
    const { accepted: here, ...open } = n;
    const there = n.withdrawn ? undefined : their?.accepted;
    const undone = !!here && undoneIn(theirs, their, here);
    const accepted = here ? !undone && here : there && !undoneIn(mine, n, there) && there;
    return {
      ...open,
      // Said anew as the accept was undone there (`settleNotes`): from then on it is owed again.
      ...(undone && their ? { at: their.at, sentIn: undefined } : {}),
      ...(answers.length ? { answers } : {}),
      ...(accepted ? { accepted } : {}),
    };
  };
  return notes.length ? { branchNotes: notes.map(joined) } : {};
}

/**
 * `theirs` as the person's «Start over» of `mine` leaves it: what a copy says up to that moment is gone from it — the
 * person's words by their time, the agent's answers to those (`re`). Else a return made earlier would bring every cleared
 * accept and remark back at the next look at the agent's file.
 */
function afterStartOver(theirs: ReviewFile, at: string | undefined): ReviewFile {
  if (at === undefined) return theirs;
  const gone = new Set<string>();
  for (const m of [...theirs.items.flatMap((i) => i.thread), ...(theirs.branchNotes ?? [])])
    if (m.from === "person" && m.at <= at) gone.add(m.id);
  const keep = (m: Message): boolean =>
    m.from === "person" ? m.at > at : !gone.has(m.re) && m.at > at;
  const notes = (theirs.branchNotes ?? []).filter(keep);
  const { branchNotes: _notes, changes, reads, ...rest } = theirs;
  return {
    ...rest,
    items: theirs.items.map((i) => ({ ...i, thread: i.thread.filter(keep) })),
    ...(notes.length ? { branchNotes: notes } : {}),
    ...(changes ? { changes: changes.filter((w) => w.at > at) } : {}),
    ...(reads ? { reads: reads.filter((m) => m.at > at) } : {}),
  };
}

export function mergeReviews(mine: ReviewFile, other: ReviewFile): ReviewFile {
  const theirs = afterStartOver(other, mine.startedOverAt);
  const startedOverAt = [mine.startedOverAt, other.startedOverAt]
    .filter((t) => t !== undefined)
    .sort()
    .at(-1);
  const said = { ...(theirs.joined ?? {}), ...(mine.joined ?? {}) };
  let own = mine;
  for (const [from, into] of Object.entries(said)) own = joinInto(own, from, into);
  const joined = { ...said, ...(own.joined ?? {}) };
  const theirById = new Map<string, ReviewItem>();
  for (const i of theirs.items) {
    const id = liveId({ joined, items: own.items }, i.id);
    const have = theirById.get(id);
    const renamed = i.id === id ? i : { ...i, id, subject: { ...i.subject, uid: id } };
    theirById.set(id, have ? { ...have, thread: mergeThreads(have.thread, i.thread) } : renamed);
  }
  const items: ReviewItem[] = own.items.map((i) => {
    const their = theirById.get(i.id);
    return their
      ? { ...i, subject: mergedSubject(i, their), thread: mergeThreads(i.thread, their.thread) }
      : i;
  });
  const mineIds = new Set(own.items.map((i) => i.id));
  for (const [id, i] of theirById) if (!mineIds.has(id) && i.thread.length) items.push(i);
  return {
    version: REVIEW_VERSION,
    branch: mine.branch,
    rounds: mergeRounds(mine.rounds, theirs.rounds),
    items,
    ...(mine.conflict ? { conflict: mine.conflict } : {}),
    ...mergedNotes(mine, theirs),
    ...mergedChanges(mine, theirs),
    ...mergedReads(mine, theirs),
    // The keeper's own: the branch's file says nothing of this machine's databases.
    ...(mine.filledAt !== undefined ? { filledAt: mine.filledAt } : {}),
    ...(startedOverAt !== undefined ? { startedOverAt } : {}),
    ...(Object.keys(joined).length ? { joined } : {}),
  };
}
