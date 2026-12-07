// The edits that did not change the screen — one section «Refactoring» at the top of the list, apart
// from the decisions, accepted with one button. What is in it is said here once; the panel, its head and `feedback.md`
// read it. What holds the merge stays the one table (./counting.ts): a component file of the section waits as
// `refactoring`, a client file that adapted to a new answer is judged through its `api-shape` item, comments and types
// hold nothing. The screen calls it «Code changed» — such an edit
// may run on input the pages did not get (g83: `ceil → floor` runs as the page opens and gives the same number on 30 years) —
// and nothing accepts it by itself any more: the setting «From now on accept such edits by themselves» is gone, and what it
// accepted (`BY_ITSELF` on the accept) goes back to the decisions as a review loads (`takeBackByItself`).
import { fileWaitOf, rootsOf } from "./counting.js";
import { verdictOf } from "./thread.js";
import type { FileSubject, Message, ReviewFile, ReviewItem, SayInput } from "./types.js";

/** The note on an accept the repository's setting gave, not the person: taken back as a review loads. */
export const BY_ITSELF = "refactoring, accepted by itself";

/** The note on taking such an accept back: the setting that gave it is gone. */
export const BY_ITSELF_GONE = "accepted by a setting that is gone — to decide again";

export interface RefactoringSection {
  /** Component files whose code changed while the pages compared draw the same (`refactoring`): they hold the merge. */
  code: ReviewItem[];
  /** Files whose lines touch comments, whitespace, the order of imports or types only: shown, they hold nothing. */
  quiet: ReviewItem[];
  /** Changes of an answer's shape while nothing on the screen differs: the item holds the merge, never by itself. */
  api: ReviewItem[];
  /** The client files that adapted to those (`FileSubject.adapts`): judged through the `api` item. */
  adapted: ReviewItem[];
}

/** The section, or null — nothing of the branch is a refactoring. `round` — the review's going round (`rootsOf`). */
export function refactoringOf(
  items: readonly ReviewItem[],
  round: number,
): RefactoringSection | null {
  const roots = rootsOf(items, round);
  const files = items.filter(
    (i): i is ReviewItem & { subject: FileSubject } =>
      i.subject.kind === "file" && i.gone === undefined,
  );
  // The one rule (`fileWaitOf`): a component's code beside a difference on screen is «cannot see», not refactoring.
  const code = files.filter(
    (i) => fileWaitOf(i.subject, i.subject.path, roots.files, roots.same) === "refactoring",
  );
  const quiet = files.filter(
    (i) => i.subject.group === "behind-action" && i.subject.touches === "nothing",
  );
  const api = roots.same
    ? items.filter((i) => i.subject.kind === "api-shape" && i.gone === undefined)
    : [];
  const apiIds = new Set(api.map((i) => i.id));
  const adapted = files.filter((i) => !!i.subject.adapts?.some((u) => apiIds.has(u)));
  return code.length || quiet.length || api.length ? { code, quiet, api, adapted } : null;
}

/** What of the section holds the merge: its components and its answers' shapes (the quiet files hold nothing). */
export const holding = (s: RefactoringSection): ReviewItem[] => [...s.code, ...s.api];

/** What «✓ Looked, accept» of the section accepts: what of it holds the merge and is not accepted yet. */
export const toAccept = (s: RefactoringSection): ReviewItem[] =>
  holding(s).filter((i) => verdictOf(i) !== "accepted");

const byItself = (m: Message) => m.from === "person" && "note" in m && m.note === BY_ITSELF;

/** An item whose standing accept the setting gave. */
export function acceptedByItself(item: ReviewItem): boolean {
  const last = item.thread.filter((m) => m.type === "accept" || m.type === "unaccept").at(-1);
  return verdictOf(item) === "accepted" && !!last && last.type === "accept" && byItself(last);
}

/**
 * Where the setting was on, what it accepted goes back to the decisions —
 * once, as the review loads (a review it took back has no such accept left). The person's own accepts stay. How many items
 * it took back.
 */
export function takeBackByItself(store: {
  get(): ReviewFile;
  say(id: string, input: SayInput): unknown;
}): number {
  const items = store.get().items.filter(acceptedByItself);
  for (const i of items) store.say(i.id, { type: "unaccept", note: BY_ITSELF_GONE });
  return items.length;
}
