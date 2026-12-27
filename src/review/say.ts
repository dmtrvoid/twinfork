// What the person saying something to an item does to a review, as a pure step: the keeper's store
// (`ReviewStore.say`, which then writes the draft) and the portal's fixtures (a review in memory
// the browser tests click through) both take it, so a fixture cannot drift from the store.
import { isCriticalTest } from "../basetests/types.js";
import { HttpError } from "../http-error.js";
import { BASE_TESTS_WORDS } from "../text/basetests-words.js";
import { COMMENT_WORDS } from "../text/comment-words.js";
import { GATE } from "../text/pile-words.js";
import { acceptRefusal, CHECKED_NOTE } from "./by-eye.js";
import { type ChangeNamed, changeOf, changesOf, reopened, type Told } from "./changes.js";
import { fileWaitOf, rootsOf } from "./counting.js";
import { aboutOf, decisionOf, ownLines } from "./note-about.js";
import { isOfNow } from "./notes.js";
import { pileOf, pilesOf } from "./piles.js";
import { partsOf, signatureOf, valuesOf } from "./signature.js";
import { describeSubject, isEdit } from "./subject.js";
import { effectAt, isOut, liveId, objectionAt, objectionsOf } from "./thread.js";
import type {
  BranchNote,
  LinesAt,
  Message,
  ReviewFile,
  ReviewItem,
  SayInput,
  Subject,
} from "./types.js";
import { BRANCH_UID } from "./uid.js";

/**
 * A file whose changed lines some no item shows (counting.ts `unshown`), by the one rule of the count and the card
 * (`fileWaitOf` with the round's Root causes): a file a root explains has no card, so a batch may take it.
 */
const unshownIn = (s: Subject, review: ReviewFile, round: number): boolean => {
  if (s.kind !== "file") return false;
  const roots = rootsOf(review.items, round);
  return fileWaitOf(s, s.path, roots.files, roots.same) === "unshown";
};

/** The refusal of a batch that takes such a file. */
const unshownInBatch = (label: string): string =>
  `${label} has lines no item shows: it is accepted on its own, after a look — not with others`;

/**
 * An accept of changes of the telling by their keys, or their parts': one of «Nothing differs» is accepted with its block, one
 * that cannot be shown is read. Whether the rest was shown only the portal knows. Throws `HttpError`.
 */
export function mustBeShown(review: ReviewFile, told: Told | null, keys: readonly string[]): void {
  const { same, reads } = pilesOf(review, told);
  const changes = told ? changesOf(told) : [];
  const own = new Set(changes.filter((c) => keys.includes(c.key)).map((c) => c.reason));
  const whole = new Set(changes.flatMap((c) => (!c.part && own.has(c.reason) ? [c.key] : [])));
  if (reads.some((r) => whole.has(r.id))) throw new HttpError(409, GATE.read);
  if (same.some((r) => whole.has(r.id))) throw new HttpError(409, GATE.same);
}

/** `id` and `at` of the new message — the caller owns what is random and what is the clock. */
export interface SayStamp {
  id: string;
  at: string;
}

/**
 * The message `input` makes on the item `itemId`, and the review with it. `told` — what the branch is told as (null — it is not):
 * a comment on a change of it is read by it. Throws `HttpError`.
 */
export function sayTo(
  review: ReviewFile,
  itemId: string,
  input: SayInput,
  stamp: SayStamp,
  round: number,
  told: Told | null = null,
): { review: ReviewFile; message: Message } {
  if (itemId === BRANCH_UID) return sayToBranch(review, input, stamp, round, told);
  // An item joined into another (one change in the code) is said to as that one.
  const id = liveId(review, itemId);
  const item = review.items.find((i) => i.id === id);
  if (!item) throw new HttpError(404, `No item “${itemId}” in the review`);
  const base = { ...stamp, round, from: "person" as const };
  let message: Message;
  if (input.type === "objection") {
    // The Effect as the root has it: the address may name it by its keys or by its label.
    const effect = effectAt(review, item, input.effect);
    if (typeof effect === "string") throw new HttpError(400, effect);
    if (objectionAt(item, effect))
      throw new HttpError(409, `“${effect.label}” already has an objection`);
    const text = input.text?.trim();
    message = { ...base, type: "objection", effect, ...(text ? { text } : {}) };
  } else if (input.type === "withdraw") {
    const objection = objectionsOf(item).find((o) => o.objection.id === input.re);
    if (!objection) throw new HttpError(404, `No objection “${input.re}” on the item`);
    if (!objection.open) throw new HttpError(409, "This objection is already withdrawn");
    message = { ...base, type: "withdraw", re: input.re };
  } else if (input.type === "remark" && input.re) {
    // «Make it a fix» on a saved remark: the same message, changed in place (no second copy of the words in the thread).
    const at = item.thread.findIndex((m) => m.id === input.re);
    const old = item.thread[at];
    if (old?.from !== "person" || old.type !== "remark")
      throw new HttpError(404, `No comment “${input.re}” on the item`);
    const { question: _question, ...rest } = old;
    const fixed: Message = { ...rest, fix: true };
    const thread = item.thread.map((m, i) => (i === at ? fixed : m));
    return {
      review: {
        ...review,
        items: review.items.map((i) => (i.id === id ? { ...item, thread } : i)),
      },
      message: fixed,
    };
  } else if (input.type === "remark") {
    const text = input.text.trim();
    if (!text) throw new HttpError(400, "A comment cannot be empty");
    const group = input.group && { ...input.group, rule: input.group.rule.trim() };
    if (group && !group.rule) throw new HttpError(400, "A group's rule cannot be empty");
    message = {
      ...base,
      type: "remark",
      text,
      ...(input.question ? { question: true } : input.fix ? { fix: true } : {}),
      ...(input.ask ? { ask: input.ask } : {}),
      ...(group ? { group } : {}),
      // What the item is as the person speaks: a fix shows it struck out over what it is then.
      was: describeSubject(item.subject).acceptedAs,
    };
  } else {
    // A critical test item is taken one by one — whichever client sends a batch (`acceptCalls`).
    if (input.type === "accept" && input.batch && isCriticalTest(item.subject))
      throw new HttpError(409, BASE_TESTS_WORDS.criticalInBatch(item.subject.label));
    // Lines no item shows are looked at, as code is — not accepted with others.
    if (input.type === "accept" && input.batch && unshownIn(item.subject, review, round))
      throw new HttpError(409, unshownInBatch(item.subject.label));
    const note = input.note?.trim();
    const no = input.type === "accept" && note !== CHECKED_NOTE ? acceptRefusal(item) : null;
    if (no) throw new HttpError(409, no);
    // An accept is signed with what is accepted: it holds while the item stays the same. One of a change inside
    // (`part`) is signed with that change's content: it holds while the change stays the same.
    const part = input.part ? partsOf(item.subject).find((p) => p.id === input.part) : undefined;
    if (input.part && !part)
      throw new HttpError(404, `No change “${input.part}” inside the item “${itemId}”`);
    const signed =
      input.type !== "accept"
        ? {}
        : part
          ? { sig: part.content, was: part.label }
          : {
              sig: signatureOf(item.subject),
              ...onValues(item.subject),
              // An accept only settles the comment on an edit that left the branch: back in it, the edit was still not shown.
              ...(isEdit(item.subject) ? { seen: pileOf(item)?.pile === "shown" } : {}),
              was: describeSubject(item.subject).acceptedAs,
            };
    message = {
      ...base,
      type: input.type,
      ...(note ? { note } : {}),
      ...signed,
      ...onPart(input.part),
    };
  }
  const next: ReviewItem = { ...item, thread: [...item.thread, message] };
  return {
    review: { ...review, items: review.items.map((i) => (i.id === id ? next : i)) },
    message,
  };
}

/**
 * A comment on the whole branch, or on a change of it (`reason`), is no item's — it is kept in `ReviewFile.branchNotes`, with
 * the round it was made in. A remark, or the withdrawal of one (of the going round's, `isOfNow` — an earlier round's holds
 * nothing, the agent answered it with a commit): there is nothing here to accept or object to. A change of the branch is
 * accepted by its key (`acceptChanges`), and a comment on it takes that accept back.
 */
function sayToBranch(
  review: ReviewFile,
  input: SayInput,
  stamp: SayStamp,
  round: number,
  told: Told | null,
): { review: ReviewFile; message: Message } {
  if (input.type === "withdraw") {
    const note = review.branchNotes?.find((n) => n.id === input.re);
    if (!note) throw new HttpError(404, `No comment “${input.re}” on the branch`);
    if (note.withdrawn) throw new HttpError(409, "This comment is already withdrawn");
    if (!isOfNow(note, review.rounds))
      throw new HttpError(409, "This comment is of an earlier round: it holds nothing");
    const branchNotes = review.branchNotes?.map((n) =>
      n === note ? { ...n, withdrawn: { at: stamp.at, sent: isOut(review, note.at) } } : n,
    );
    return {
      review: { ...review, branchNotes },
      message: { ...stamp, round, from: "person", type: "withdraw", re: note.id },
    };
  }
  if (input.type === "remark" && input.re) {
    const note = review.branchNotes?.find((n) => n.id === input.re);
    if (!note) throw new HttpError(404, `No comment “${input.re}” on the branch`);
    const { question: _question, ...rest } = note;
    const fixed = { ...rest, fix: true as const };
    return {
      review: {
        ...review,
        branchNotes: review.branchNotes?.map((n) => (n === note ? fixed : n)),
      },
      message: fixed,
    };
  }
  if (input.type !== "remark")
    throw new HttpError(
      400,
      "The whole branch takes comments only: there is nothing on it to accept or object to",
    );
  const text = input.text.trim();
  if (!text) throw new HttpError(400, "A comment cannot be empty");
  const { reason } = input;
  const on = reason === undefined ? null : onChange(review, { ...input, reason }, stamp, told);
  const message = {
    ...stamp,
    round,
    from: "person" as const,
    type: "remark" as const,
    text,
    ...(input.question ? { question: true as const } : input.fix ? { fix: true as const } : {}),
    ...(input.ask ? { ask: input.ask } : {}),
    ...(on ? on.of : {}),
    ...(on && input.take ? { take: true as const } : {}),
  };
  const before = on?.review ?? review;
  return { review: { ...before, branchNotes: [...(before.branchNotes ?? []), message] }, message };
}

/**
 * The change a comment is on, as the comment keeps it — read from the branch, so that the agent is sent to the lines that are
 * the change's and to no others — and the review with the accept of it taken back: the comment is the last word now.
 */
function onChange(
  review: ReviewFile,
  input: { reason: string; change?: ChangeNamed["change"]; lines?: LinesAt; decision?: string },
  stamp: SayStamp,
  told: Told | null,
): { of: Required<Pick<BranchNote, "reason" | "change">>; review: ReviewFile } {
  const changes = changesOf(told);
  const on = changeOf(input, changes);
  if (!told || !on) throw new HttpError(409, COMMENT_WORDS.toldAnew);
  const { key, n, reason, part } = on;
  const of = part ?? reason;
  if (input.lines && input.decision !== undefined)
    throw new HttpError(400, "A comment is about lines or about a decision, not both");
  const lines = input.lines && ownLines(input.lines, of, told);
  if (lines === null) throw new HttpError(409, COMMENT_WORDS.otherLines);
  const decision = decisionOf(of, input.decision);
  if (input.decision !== undefined && !decision) throw new HttpError(409, COMMENT_WORDS.toldAnew);
  return {
    of: { reason: key, change: aboutOf(n, reason, told, { part, lines, decision }) },
    review: reopened(review, on, changes, stamp.at),
  };
}

/** The change inside the item a word is about (a row of the lens), when it is about one. */
const onPart = (part: string | undefined) => (part ? { part } : {});

/**
 * What the item shows, signed apart: a cause's values only when there is more than one (one alone is what `sig` already
 * stands on); the results of an edit always — its `sig` is of its lines.
 */
const onValues = (s: Subject) => {
  const vals = valuesOf(s);
  return vals && vals.length > (s.kind === "edit" ? 0 : 1) ? { vals } : {};
};
