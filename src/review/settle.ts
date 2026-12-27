// A word of the person's on a difference is a word on the edit it comes from. In a review kept before its items were edits
// (and in a copy of one the agent answers) the words stand on the differences: here they are taken over. A comment moves to
// the edit with its answers. An accept stands on what the person looked at: an edit is taken as accepted only when everything
// it was seen by was — in doubt it is left to decide, a question twice is better than a change nobody looked at. Pure.
import { CARRIED_NOTE, isBlind } from "./by-eye.js";
import { fileWait, rootsOf } from "./counting.js";
import { signatureOf, valuesOf } from "./signature.js";
import { describeSubject, isEdit } from "./subject.js";
import { acceptOf, lastAccept, mergeThreads, uncheckedIn, verdictOf } from "./thread.js";
import type {
  EditSubject,
  FileSubject,
  Message,
  PersonRemark,
  PersonVerdict,
  ReviewFile,
  ReviewItem,
} from "./types.js";

/** `review` with the comments on differences moved to their edits. */
export function settled(review: ReviewFile): ReviewFile {
  const roots = rootsOf(review.items, 0);
  if (!roots.byEdit) return review;
  const given = new Map<string, Message[]>();
  const byId = new Map(review.items.map((i) => [i.id, i]));
  const items = review.items.map((i) => {
    const to = isEdit(i.subject) ? undefined : (i.edits ?? []).find((e) => roots.ids.has(e));
    const own = to === undefined ? [] : commentsOf(i);
    if (to === undefined || !own.length) return i;
    given.set(to, mergeThreads(given.get(to) ?? [], stillOwed(i, own, byId.get(to))));
    return { ...i, thread: i.thread.filter((m) => !own.some((o) => o.id === m.id)) };
  });
  if (!given.size) return review;
  return {
    ...review,
    items: items.map((i) => {
      const said = given.get(i.id);
      return said ? { ...i, thread: mergeThreads(i.thread, said) } : i;
    }),
  };
}

/**
 * The comments as they stand in the edit's thread. One still owed an answer, written before the person accepted the edit — they
 * did not know it was the edit's — is put after that accept: the last word is the comment, not an accept that never saw it.
 */
function stillOwed(from: ReviewItem, own: Message[], to: ReviewItem | undefined): Message[] {
  const accept = to && verdictOf(to) === "accepted" ? acceptOf(to) : undefined;
  const open = ["remark", "fixed"].includes(verdictOf(from));
  if (!accept || !open) return own;
  const after = Date.parse(accept.at);
  return own.map((m, k) =>
    m.at > accept.at ? m : { ...m, at: new Date(after + k + 1).toISOString() },
  );
}

/** The comments on an item and the agent's answers to them, each comment with what it was said of. */
function commentsOf(item: ReviewItem): Message[] {
  const remarks = item.thread.filter(
    (m): m is PersonRemark => m.from === "person" && m.type === "remark",
  );
  const ids = new Set(remarks.map((m) => m.id));
  const { title, acceptedAs } = describeSubject(item.subject);
  const was = acceptedAs && acceptedAs !== title ? `${title}: ${acceptedAs}` : title;
  return item.thread.flatMap((m): Message[] => {
    if (m.from === "agent") return ids.has(m.re) ? [m] : [];
    return m.type === "remark" ? [{ ...m, was: m.was ?? was }] : [];
  });
}

/**
 * The first time the review is made of edits: each edit nobody has said a word on is accepted if all it was seen by is — every
 * difference tied to it, surely or maybe, and every file of it that waited for a look. One seen by nothing was never decided.
 * `round` — the going round: an accept to be checked again in it is no accept to stand on.
 */
export function carried(review: ReviewFile, round: number): ReviewFile {
  const items = review.items.map((i) => {
    const s = i.subject;
    if (!isEdit(s) || s.tier === "basket" || i.thread.some((m) => m.from === "person")) return i;
    const by = standsOn(i.id, s, review.items);
    const accepts = by.map((b) => {
      if (verdictOf(b) === "accepted" && !uncheckedIn(b, round))
        return acceptOf(b) ?? lastAccept(b);
      return isBlind(b) ? lastAccept(b) : undefined;
    });
    if (!accepts.length || accepts.some((a) => a === undefined)) return i;
    // What the server answers was no look at an element the edit draws (`EditSubject.answered`).
    const answered = new Set(s.answered?.map((a) => a.uid));
    const looked = by.some((b) => !answered.has(b.id) && !isBlind(b));
    return { ...i, thread: [...i.thread, acceptAs(i.id, s, accepts as PersonVerdict[], looked)] };
  });
  return { ...review, items };
}

/** What the person decided of an edit before it was an item: the differences it was seen by, and its files that waited. */
function standsOn(uid: string, edit: EditSubject, items: readonly ReviewItem[]): ReviewItem[] {
  const there = items.filter((i) => i.gone === undefined);
  const ids = new Set(there.map((i) => i.id));
  return there.filter((i) => {
    const s = i.subject;
    if (s.kind === "file") return waitedFor(s, edit);
    if (!i.edits?.includes(uid)) return false;
    // An element under a value was accepted with the value: it has no accept of its own.
    return !("under" in s && s.under && ids.has(s.under));
  });
}

/** The file waited for a look because of the edit: at lines no item showed only when they are the edit's. */
function waitedFor(f: FileSubject, edit: EditSubject): boolean {
  const own = edit.parts.filter((p) => p.file === f.path);
  if (!own.length) return false;
  const wait = fileWait(f);
  if (wait !== "unshown") return wait !== null;
  return (f.unshown ?? []).some((r) =>
    own.some((p) => r.line <= Math.max(p.start, p.end) && r.end >= p.start),
  );
}

/** The accept of an edit made of those of its differences: the last of them, signed with what the edit is now. */
function acceptAs(
  uid: string,
  s: EditSubject,
  accepts: readonly PersonVerdict[],
  seen: boolean,
): PersonVerdict {
  const last = accepts.reduce((a, b) => (b.at > a.at ? b : a));
  return {
    id: `carried-${uid}`,
    at: last.at,
    round: last.round,
    from: "person",
    type: "accept",
    note: CARRIED_NOTE,
    sig: signatureOf(s),
    vals: valuesOf(s),
    was: s.label,
    // Its files were accepted without viewing, and nothing else of it was decided: nobody looked at it then either — it is read as
    // one accepted without a look (pile-rule.ts `wasBlind`).
    seen,
  };
}
