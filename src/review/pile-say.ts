// What the person says to a pile as a whole: «Accept» of «Nothing differs», «read» of what cannot be shown. Each takes the ids the
// screen drew and says it only of those that stand in the pile now: what left it meanwhile stays open. Pure.
import { acceptChanges, changesOf, type Told } from "./changes.js";
import { pilesOf, readMarks } from "./piles.js";
import type { SayStamp } from "./say.js";
import { signatureOf, valuesOf } from "./signature.js";
import { describeSubject } from "./subject.js";
import type {
  ChangeWord,
  PersonVerdict,
  ReviewFile,
  ReviewItem,
  SameBy,
  SameRow,
} from "./types.js";

/** The note on an accept given with the others of «Nothing differs»: the proof is written beside it. */
export const SAME_ACCEPT_NOTE = "nothing differs";

/** Of `ids` only those in «Nothing differs» now: what left the block since it was drawn stays open. */
export function sameAccepted(
  review: ReviewFile,
  ids: readonly string[],
  on: boolean,
  stamp: SayStamp,
  round: number,
  told: Told | null,
): ReviewFile {
  const asked = new Set(ids);
  const rows = pilesOf(review, told).same.filter((r) => asked.has(r.id) && r.accepted !== on);
  if (!rows.length) return review;
  return told
    ? changesAccepted(review, rows, on, stamp.at, told)
    : editsAccepted(review, rows, on, stamp, round);
}

function editsAccepted(
  review: ReviewFile,
  rows: readonly SameRow[],
  on: boolean,
  { id, at }: SayStamp,
  round: number,
): ReviewFile {
  const said = new Map(
    rows.map((r, i) => [r.id, { by: r.by, base: { id: `${id}-${i + 1}`, at, round } }]),
  );
  const items = review.items.map((item): ReviewItem => {
    const own = said.get(item.id);
    if (!own) return item;
    const word: PersonVerdict = on
      ? acceptedAs(item, own.base, own.by)
      : { ...own.base, from: "person", type: "unaccept" };
    return { ...item, thread: [...item.thread, word] };
  });
  return { ...review, items };
}

/** Signed as any accept: another code of it opens it again. */
function acceptedAs(
  { subject }: ReviewItem,
  base: Pick<PersonVerdict, "id" | "at" | "round">,
  proof: SameBy[],
): PersonVerdict {
  const vals = valuesOf(subject);
  return {
    ...base,
    from: "person",
    type: "accept",
    note: SAME_ACCEPT_NOTE,
    sig: signatureOf(subject),
    ...(vals?.length ? { vals } : {}),
    seen: false,
    was: describeSubject(subject).acceptedAs,
    proof,
  };
}

/** A change is accepted with its parts, as by its own «Accept». */
function changesAccepted(
  review: ReviewFile,
  rows: readonly SameRow[],
  on: boolean,
  at: string,
  told: Told,
): ReviewFile {
  const changes = changesOf(told);
  const proofs = new Map<string, SameBy[]>();
  for (const { id, by } of rows) {
    const whole = changes.find((c) => c.key === id && !c.part);
    for (const c of changes) if (c.reason === whole?.reason) proofs.set(c.key, by);
  }
  // An accept an earlier Twinfork took without a look is none here: it does not stand in the way of this one.
  const isBlind = (w: ChangeWord) => w.type === "accept" && w.unseen && proofs.has(w.key);
  const before = { ...review, changes: review.changes?.filter((w) => !isBlind(w)) };
  const next = acceptChanges(before, [...proofs.keys()], on, at, told);
  return {
    ...next,
    changes: next.changes?.map((w) => {
      const proof = proofs.get(w.key);
      return proof && w.type === "accept" && w.at === at ? { ...w, proof } : w;
    }),
  };
}

/** Of `ids` only those in «Cannot be shown» now. */
export function markedRead(
  review: ReviewFile,
  ids: readonly string[],
  on: boolean,
  at: string,
  told: Told | null,
): ReviewFile {
  const marks = readMarks(review, told, new Set(ids), on, at);
  if (!marks.length) return review;
  const fresh = new Set(marks.map((m) => m.key));
  return { ...review, reads: [...(review.reads ?? []).filter((m) => !fresh.has(m.key)), ...marks] };
}
