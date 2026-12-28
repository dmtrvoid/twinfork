// «Start over»: what the person's words on a review amount to, for the button and the dialog; and the review after it. Pure.
import { isEntry, isTask } from "./subject.js";
import { acceptOf, openObjections } from "./thread.js";
import type { EditSubject, Message, ReviewFile, ReviewItem, Subject } from "./types.js";

/** An item the diff still has: one that left it (`gone`) lives by its words only. */
const live = (i: ReviewItem): boolean => i.gone === undefined;

/** A task's own words are its first remark (round 0, src/tasks/import.ts): the task, not a mark of this review. */
export const isTaskText = (i: ReviewItem, m: Message): boolean =>
  isTask(i.subject) && m.from === "person" && m.type === "remark" && m.round === 0;

/** The words of an item said in the review. */
const said = (i: ReviewItem): Message[] => i.thread.filter((m) => !isTaskText(i, m));

/**
 * The comments «Start over» takes back: the person's remarks and objections not withdrawn, on the items and on the whole
 * branch (a question is a remark).
 */
export function commentsIn(review: Pick<ReviewFile, "items" | "branchNotes">): number {
  let n = (review.branchNotes ?? []).filter((note) => !note.withdrawn).length;
  for (const i of review.items)
    n +=
      openObjections(i).length +
      said(i).filter((m) => m.from === "person" && m.type === "remark").length;
  return n;
}

/**
 * The accepts «Start over» takes back: items with an accept standing (not taken back, not changed since). Items, not the
 * head's decisions — a group of seven accepted members is one decision there and seven accepts here; the dialog says «items».
 */
export const acceptedIn = (review: Pick<ReviewFile, "items">): number =>
  review.items.filter((i) => live(i) && acceptOf(i) !== undefined).length;

/** The review has a word of the person's to take back (an accept, an undone accept, a remark, a mark «read»): «Start over» is on. */
export const hasWords = (
  review: Pick<ReviewFile, "items" | "branchNotes" | "changes" | "reads">,
): boolean =>
  review.items.some((i) => live(i) && said(i).length > 0) ||
  !!review.branchNotes?.length ||
  !!review.changes?.length ||
  !!review.reads?.length;

/** As before any page was opened: a task is linked to nothing on its page, a change of the branch was shown by nothing. */
function unopened(s: Subject): Subject {
  if (s.kind === "edit") return unseen(s);
  if (!isTask(s) || !s.link) return s;
  const { link: _link, ...task } = s;
  return task;
}

/** A change of the branch: its name and its place in the code stay, what showed it goes. */
function unseen({
  answered: _answered,
  been: _been,
  drawn: _drawn,
  alone: _alone,
  led: _led,
  checks: _checks,
  looked: _looked,
  sought: _sought,
  unread: _unread,
  blind: _blind,
  lines: _lines,
  byDefault: _byDefault,
  guessedOn: _guessedOn,
  change: _change,
  ...edit
}: EditSubject): EditSubject {
  return { ...edit, shown: [], maybe: [] };
}

/**
 * The review after «Start over» at `at`: no accept, no remark and no mark «read» of the person's — on any item, on a change of the branch, on
 * the branch whole — and nothing the screen found — the page as it opens finds its changes again, what the person's clicks led
 * to does not come back by itself. The changed files, the tasks (their own words) and the rounds stay. `startedOverAt` is kept
 * so a copy that still has the old words does not bring them back (`mergeReviews`).
 */
export function startedOver(review: ReviewFile, at: string): ReviewFile {
  const items = review.items
    .filter((i) => live(i) && !isEntry(i.subject))
    .map((i) => ({
      ...i,
      subject: unopened(i.subject),
      thread: i.thread.filter((m) => isTaskText(i, m)),
    }));
  const { branchNotes: _notes, changes: _changes, reads: _reads, ...rest } = review;
  return { ...rest, items, startedOverAt: at };
}

/** The review was started over in its going round: what is found now is found anew, it is not what the round brought. */
export const startedOverNow = (review: Pick<ReviewFile, "rounds" | "startedOverAt">): boolean =>
  review.startedOverAt !== undefined && review.startedOverAt > (review.rounds.at(-1)?.at ?? "");
