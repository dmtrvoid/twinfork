// The three piles the changes of a branch stand in: cards — shown, or to be shown —, accepted one by one; «Nothing differs» — one
// accept for all; «Cannot be shown» — read, never accepted. One reading for the keeper and the portal: the blocks on screen are
// drawn from the readiness, not made anew. Where one edit stands — pile-rule.ts. Pure.
import { shares } from "../compare/change-numbers.js";
import { namesTest, readCannot } from "../reasons/cannot.js";
import { piecesNamed } from "../reasons/code-of.js";
import type { Reason } from "../reasons/types.js";
import { withWays } from "../reasons/way.js";
import { changesOf, followed, notesByChange, type Told, type ToldChange } from "./changes.js";
import { answerOf, isAnswered, isLive, isOfNow, sentIn } from "./notes.js";
import { answerOn, contradicted, pileOf, wasBlind } from "./pile-rule.js";
import { acceptHolds, hash, signatureOf } from "./signature.js";
import { acceptOf, conversationOf, owed, verdictOf } from "./thread.js";
import type {
  EditSubject,
  PersonRemark,
  Pile,
  ReadMark,
  ReadRow,
  ReviewFile,
  ReviewItem,
  SameBy,
  SameRow,
} from "./types.js";

export { contradicted, pileOf, wasBlind } from "./pile-rule.js";

export interface Piles {
  /** Cards, in the list's order: uids of edits, keys of changes of the telling. */
  cards: string[];
  same: SameRow[];
  reads: ReadRow[];
}

type EditItem = ReviewItem & { subject: EditSubject };

/** The edits the branch has now: one that left the diff lives by its words only. */
const editsIn = (items: readonly ReviewItem[]): EditItem[] =>
  items.filter((i): i is EditItem => i.subject.kind === "edit" && i.gone === undefined);

/**
 * The edits a change of the telling is made of: those its main lines share a line with; none — those any of its lines but the
 * tests' do. An edit two changes name is of both: what is not known of it keeps either from «Nothing differs».
 */
function editsOf(reason: Reason, told: Told, items: readonly ReviewItem[]): EditItem[] {
  const pieces = piecesNamed(reason.fragments, told);
  const edits = editsIn(items);
  const by = (own: typeof pieces) =>
    edits.filter((i) => i.subject.parts.some((e) => own.some((p) => shares(e, p))));
  const main = by(pieces.filter((p) => p.role === "main"));
  return main.length ? main : by(pieces.filter((p) => p.role !== "test"));
}

/** What said the change is the same in both versions no longer holds: its accept with «Nothing differs» is none. */
export const proofFell = (reason: Reason, told: Told, items: readonly ReviewItem[]): boolean =>
  editsOf(reason, told, items).some((i) => contradicted(i.subject));

/** What several edits are confirmed by, each way said once. */
function together(by: readonly SameBy[]): SameBy[] {
  const names = new Map<SameBy["how"], Set<string>>();
  for (const { how, names: own } of by)
    names.set(how, new Set([...(names.get(how) ?? []), ...own]));
  return [...names].map(([how, of]) => ({ how, names: [...of] }));
}

/** Where a change of the telling stands; that it was shown only the portal knows, so it is never `shown` here. */
export function pileOfChange(reason: Reason, told: Told, items: readonly ReviewItem[]): Pile {
  const edits = editsOf(reason, told, items);
  const cannot = readCannot(reason.cannot);
  if (cannot.ok) {
    const differ = edits.flatMap((i) => i.subject.testsDiffer ?? []);
    const testHolds = namesTest(cannot.cannot, differ);
    return {
      pile: "read",
      why: { is: "cannot", cannot: cannot.cannot, ...(testHolds ? { testHolds } : {}) },
    };
  }
  if (withWays([reason])[0]?.scenario) return { pile: "to-show" };
  const live = edits.flatMap((i) => pileOf(i) ?? []);
  if (edits.length && !live.length) return { pile: "same", by: [{ how: "no-effect", names: [] }] };
  const same = live.flatMap((p) => (p.pile === "same" ? p.by : []));
  if (live.length && live.every((p) => p.pile === "same"))
    return { pile: "same", by: together(same) };
  const differ = [...new Set(edits.flatMap((i) => i.subject.testsDiffer ?? []))];
  if (differ.length) return { pile: "read", why: { is: "tests-differ", tests: differ } };
  // The agent's block asks a refactoring for neither steps nor a word why: its tests speak for it, and here they say nothing.
  const red = [...new Set(edits.flatMap((i) => i.subject.testsUnclear ?? []))];
  if (red.length) return { pile: "read", why: { is: "tests-silent", red } };
  if (reason.fragments.some((f) => f.role === "test"))
    return { pile: "read", why: { is: "tests-silent" } };
  return { pile: "read", why: { is: "no-steps" } };
}

/** What the person may accept or read as one row, and its words in the review. */
interface Thing {
  id: string;
  n?: number;
  name: string;
  pile: Pile;
  /** The code a mark «read» is of, beside the agent's word. */
  code: string;
  accepted: boolean;
  /** When it was accepted, while that stands — also without a look, by an earlier Twinfork: where nothing is accepted, it is «read». */
  takenAt?: string;
  /** The agent's last answer. */
  answeredAt?: string;
  asked?: ReadRow["asked"];
}

function ofEdit(item: EditItem, review: ReviewFile): Thing | null {
  const pile = pileOf(item);
  if (!pile) return null;
  const s = item.subject;
  const accept = verdictOf(item) === "accepted" ? acceptOf(item) : undefined;
  // One without a look is asked of the thread itself: it is no verdict «accepted».
  const last = conversationOf(item)
    .filter((m) => m.from === "person")
    .at(-1);
  const blind =
    last?.from === "person" &&
    last.type === "accept" &&
    wasBlind(last, s) &&
    (last.sig === undefined || acceptHolds(last.sig, s, last.vals));
  const taken = accept ?? (blind ? last : undefined);
  const remark = owed(item).remark;
  const answer = answerOn(item);
  return {
    id: item.id,
    name: s.label,
    pile,
    code: signatureOf(s),
    accepted: !!accept,
    ...(taken ? { takenAt: taken.at } : {}),
    ...(answer ? { answeredAt: answer.at } : {}),
    ...askedBy(remark, review),
  };
}

function askedBy(remark: PersonRemark | undefined, { rounds }: ReviewFile): Pick<Thing, "asked"> {
  if (remark?.ask !== "proof") return {};
  return { asked: { at: remark.at, sent: sentIn(remark, rounds) !== undefined } };
}

function ofChange(
  { key, n, reason }: ToldChange,
  review: ReviewFile,
  told: Told,
  notes: ReturnType<typeof notesByChange>,
): Thing {
  const given = review.changes?.find((w) => w.key === key && w.type === "accept");
  const word = given?.proof && proofFell(reason, told, review.items) ? undefined : given;
  const said = notes.get(key) ?? [];
  const answers = said.flatMap((x) => (isAnswered(x) ? (answerOf(x)?.at ?? []) : []));
  const asks = said.filter(
    (x) => x.ask === "proof" && isLive(x) && isOfNow(x, review.rounds) && !isAnswered(x),
  );
  return {
    id: key,
    n,
    name: reason.name,
    pile: pileOfChange(reason, told, review.items),
    code: key,
    accepted: !!word && !word.unseen,
    ...(word ? { takenAt: word.at } : {}),
    ...(answers.length ? { answeredAt: answers.reduce((a, b) => (b > a ? b : a)) } : {}),
    ...askedBy(asks.at(-1), review),
  };
}

/** What stands in the piles, in the list's order: the changes of the telling, else the edits. */
function thingsOf(kept: ReviewFile, told: Told | null): Thing[] {
  if (!told) return editsIn(kept.items).flatMap((i) => ofEdit(i, kept) ?? []);
  const changes = changesOf(told);
  const review = followed(kept, changes);
  const notes = notesByChange(review.branchNotes ?? [], changes);
  return changes.flatMap((c) => (c.part ? [] : [ofChange(c, review, told, notes)]));
}

/** What a mark «read» stands on: the code and the agent's word why it cannot be shown. */
const digestOf = ({ code, pile }: Thing): string =>
  hash(
    JSON.stringify([
      code,
      pile.pile === "read" && pile.why.is === "cannot" ? pile.why.cannot : null,
    ]),
  );

/** The last word on it decides: of this code, with the agent silent since. An accept that stands is one, given before it was here. */
function isRead(t: Thing, marks: readonly ReadMark[] | undefined): boolean {
  const mark = marks?.filter((m) => m.key === t.id).reduce<ReadMark | undefined>(later, undefined);
  const at = mark && (t.takenAt === undefined || mark.at >= t.takenAt) ? mark.at : t.takenAt;
  if (at === undefined || (t.answeredAt !== undefined && t.answeredAt > at)) return false;
  return at === mark?.at ? mark.on && mark.of === digestOf(t) : true;
}

const later = (a: ReadMark | undefined, b: ReadMark): ReadMark => (a && a.at > b.at ? a : b);

export function pilesOf(review: ReviewFile, told: Told | null): Piles {
  const out: Piles = { cards: [], same: [], reads: [] };
  for (const t of thingsOf(review, told)) {
    const { id, name, pile, accepted, asked } = t;
    const row = { id, ...(t.n === undefined ? {} : { n: t.n }), name };
    if (pile.pile === "same") out.same.push({ ...row, by: pile.by, accepted });
    else if (pile.pile === "read")
      out.reads.push({
        ...row,
        why: pile.why,
        read: isRead(t, review.reads),
        ...(asked ? { asked } : {}),
      });
    else out.cards.push(id);
  }
  return out;
}

/** The marks «read» (`on`), or «not read», on those of `ids` that are not marked so already. */
export function readMarks(
  review: ReviewFile,
  told: Told | null,
  ids: ReadonlySet<string>,
  on: boolean,
  at: string,
): ReadMark[] {
  return thingsOf(review, told).flatMap((t) =>
    ids.has(t.id) && t.pile.pile === "read" && isRead(t, review.reads) !== on
      ? [{ key: t.id, of: digestOf(t), at, on }]
      : [],
  );
}
