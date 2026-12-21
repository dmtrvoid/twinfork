// The files of a review the person accepted by
// looking, where the comparison could not or did not see the edit. They hold nothing — the person decided —, but the end card
// and the head name them, so «Review complete» does not pass for «compared». What waits and why stays the one table
// (./counting.ts); a file accepted «without viewing» is not looked at and is not here, nor is the section «Code changed»: its
// pages were compared as they opened.
// The
// files accepted without viewing, and the edits of the branch accepted before anything of them was on screen, are named too —
// «Accepted, not all of it seen» in place of «Review complete» — and hold the merge. Which accept is one is said here once: of a
// file every input writes it the same way (`blindAccept`), of an edit the keeper does by what was on screen (`lookedAt`).
import { type FileWait, fileWaitOf, rootsOf } from "./counting.js";
import { sawOnly } from "./signature.js";
import { acceptOf, verdictOf } from "./thread.js";
import type { EditSubject, ReviewItem, SayInput } from "./types.js";

/** The note on a file's accept given without looking («Accept without viewing»). */
export const BLIND_ACCEPT_NOTE = "refactoring, nothing on screen";

/**
 * The note on a file's accept given by «I checked these N myself» of the merge dialog: places the screen cannot prove (touch,
 * a phone, another browser, a timer) the person tried on their own — the review's record and `feedback.md` say it so.
 */
export const CHECKED_NOTE = "checked by the person";

/** The note on an accept an edit took over from what it was seen by (review/settle.ts). */
export const CARRIED_NOTE = "accepted as its differences were";

/** That accept as the merge sends it (review/service.ts `merge`, `checked`). */
export const checkedAccept = () => ({ type: "accept", note: CHECKED_NOTE }) satisfies SayInput;

/** An accept without viewing as every input sends it: a file's button, a group's «Accept all». */
export const blindAccept = () => ({ type: "accept", note: BLIND_ACCEPT_NOTE }) satisfies SayInput;

/**
 * There was something to look at: a difference that is the edit's, or may be, was on screen; or the screen was shown to stay the
 * same — its check was played, its components drew the pages opened. What runs nowhere has nothing to show. A page opened with
 * none of that is no look: the difference may be on another record of it, or after an action — unless the comparison does not
 * read that page whole: what is there only the person can tell, and the page was before them. What is left out of the list
 * (the basket) asks for no look.
 */
export const lookedAt = (s: EditSubject): boolean =>
  s.tier !== "item" ||
  s.shown.length > 0 ||
  s.been === true ||
  s.maybe.length > 0 ||
  // A check that did not reach the change proves nothing of it.
  (!!s.checks?.length && !s.notReached) ||
  s.drawn === true ||
  // On a screen only the branch has: there is nothing in base to set beside it, the look is the whole of it.
  !!s.alone ||
  !!s.led ||
  // The tests of both versions confirmed it is a refactoring: the proof stands where a look would (decisions 2026-12-18).
  !!s.tested?.length ||
  !!s.unread?.length;

/** The item's standing accept was given without seeing it: a file's by its note, an edit's by what the keeper wrote with it. */
export function isBlind(item: ReviewItem | undefined): boolean {
  if (!item || verdictOf(item) !== "accepted") return false;
  const accept = acceptOf(item);
  if (accept?.note === BLIND_ACCEPT_NOTE) return true;
  // The person tried it on their own.
  if (item.subject.kind !== "edit" || accept?.note === CHECKED_NOTE) return false;
  // Written while an answer of the server stood for a look at an element the edit draws: it signed the answer and nothing else.
  const answered = item.subject.answered?.map((a) => a.uid) ?? [];
  if (accept?.seen && sawOnly(accept.vals ?? [], answered) && !lookedAt(item.subject)) return true;
  if (accept?.seen !== undefined) return !accept.seen;
  // Taken over from what it was seen by before accepts kept this (settle.ts): those were looked at, or said otherwise.
  if (accept?.note === CARRIED_NOTE) return false;
  // Written before it was kept: what it showed was signed with it, else what is known of the edit now.
  return (!accept?.vals?.length || sawOnly(accept.vals, answered)) && !lookedAt(item.subject);
}

export interface ByEye {
  /** Repo-relative paths of files and addresses of new pages, the review's order. */
  paths: string[];
  /** Some of them are on a page that was compared, in part: «not compared» would say too little was done. */
  inPart: boolean;
}

/** How a file's standing accept was given — by a look or without viewing — with its path and wait; null — no such accept. */
interface Accepted {
  how: "eye" | "blind";
  /** A file's path in the repository, a new page's address, or an edit's name. */
  path: string;
  /** Why the file waits; absent — a page. */
  wait?: FileWait;
}

function acceptedHow(item: ReviewItem, roots: ReturnType<typeof rootsOf>): Accepted | null {
  const s = item.subject;
  // A page base does not have: there is nothing to compare it with, an accept of it is a look.
  if (s.kind === "new-page")
    return item.gone === undefined && verdictOf(item) === "accepted"
      ? { how: "eye", path: s.page }
      : null;
  // An edit accepted without seeing it: named as the list names it, not by its files.
  if (s.kind === "edit")
    return item.gone === undefined && isBlind(item) ? { how: "blind", path: s.label } : null;
  if (s.kind !== "file" || item.gone !== undefined || verdictOf(item) !== "accepted") return null;
  // In a review made of edits a file is nobody's to accept.
  if (roots.byEdit) return null;
  const wait = fileWaitOf(s, s.path, roots.files, roots.same);
  if (!wait || wait === "refactoring") return null;
  // The writer side is one too: every input that accepts a file without a look sends `blindAccept()` (the file's button, the
  // group «Unlinked → Accept all»; A takes no file). An accept with no note is read as before: by eye.
  const how = isBlind(item) ? "blind" : "eye";
  return { how, path: s.path, wait };
}

/** Both readings in one pass: the files accepted by eye and without viewing. `round` — the going round (`rootsOf`). */
export function acceptsOf(
  items: readonly ReviewItem[],
  round: number,
): { byEye: ByEye; blind: string[] } {
  const roots = rootsOf(items, round);
  const byEye: ByEye = { paths: [], inPart: false };
  const blind: string[] = [];
  for (const item of items) {
    const a = acceptedHow(item, roots);
    if (a?.how === "blind") blind.push(a.path);
    else if (a?.how === "eye") {
      byEye.paths.push(a.path);
      if (a.wait === "in-part") byEye.inPart = true;
    }
  }
  return { byEye, blind };
}

/** The files accepted by eye. */
export const byEyeOf = (items: readonly ReviewItem[], round: number): ByEye =>
  acceptsOf(items, round).byEye;

/**
 * The files accepted without viewing — nothing compared them and nobody looked. They hold nothing (the merge is the
 * person's), the end card and the head name them. Repo-relative paths, the review's order.
 */
export const withoutViewingOf = (items: readonly ReviewItem[], round: number): string[] =>
  acceptsOf(items, round).blind;
