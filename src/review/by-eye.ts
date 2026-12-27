// How a thing of the review was accepted, and whether it may be. The keeper takes an accept of an edit only once something of it
// was before the person (`acceptRefusal`): whoever sends the word — a button, a key, a page left open since yesterday — is asked
// the same. Then the files of a review the person accepted by looking, where the comparison could not or did not see the edit:
// they hold nothing — the person decided —, but the end card and the head name them, so «Review complete» does not pass for
// «compared». What waits and why stays the one table (./counting.ts); the section «Code changed» is not here: its pages were
// compared as they opened.
import { GATE } from "../text/pile-words.js";
import { type FileWait, fileWaitOf, rootsOf } from "./counting.js";
import { OWN_CHECK_NOTE, pileOf, wasBlind } from "./pile-rule.js";
import { acceptHolds } from "./signature.js";
import { conversationOf, verdictOf } from "./thread.js";
import type { ReviewItem, SayInput } from "./types.js";

export {
  BLIND_NOTE as BLIND_ACCEPT_NOTE,
  OWN_CHECK_NOTE as CHECKED_NOTE,
  TAKEN_OVER_NOTE as CARRIED_NOTE,
} from "./pile-rule.js";

/** An accept with that note as the merge sends it (review/service.ts `merge`, `checked`). */
export const checkedAccept = () => ({ type: "accept", note: OWN_CHECK_NOTE }) satisfies SayInput;

/**
 * Why an accept of the item by itself is refused, in words; null — it is taken. An edit is accepted once something of it was
 * shown; what is the same in both versions — with its block, what cannot be shown — never. One that left the branch, or cannot
 * change the app, stands in no pile: an accept only settles the comment on it.
 */
export function acceptRefusal(item: ReviewItem): string | null {
  const pile = item.gone === undefined ? pileOf(item)?.pile : undefined;
  if (pile === "to-show") return GATE.notShown;
  return pile === "same" || pile === "read" ? GATE[pile] : null;
}

/** The person's last word on the item is an accept an earlier Twinfork took without a look, of the same code: no verdict «accepted». */
export function isBlind(item: ReviewItem | undefined): boolean {
  if (!item) return false;
  const last = conversationOf(item)
    .filter((m) => m.from === "person")
    .at(-1);
  if (last?.type !== "accept" || !wasBlind(last, item.subject)) return false;
  return last.sig === undefined || acceptHolds(last.sig, item.subject, last.vals);
}

export interface ByEye {
  /** Repo-relative paths of files and addresses of new pages, the review's order. */
  paths: string[];
  /** Some of them are on a page that was compared, in part: «not compared» would say too little was done. */
  inPart: boolean;
}

/** The path of a file accepted by a look and why it waited, or the address of a new page; null — no such accept. */
function lookedOf(
  item: ReviewItem,
  roots: ReturnType<typeof rootsOf>,
): { path: string; wait?: FileWait } | null {
  const s = item.subject;
  if (item.gone !== undefined || verdictOf(item) !== "accepted") return null;
  // A page base does not have: there is nothing to compare it with, an accept of it is a look.
  if (s.kind === "new-page") return { path: s.page };
  // In a review made of edits a file is nobody's to accept.
  if (s.kind !== "file" || roots.byEdit) return null;
  const wait = fileWaitOf(s, s.path, roots.files, roots.same);
  return wait && wait !== "refactoring" ? { path: s.path, wait } : null;
}

/** The files accepted by eye. `round` — the going round (`rootsOf`). */
export function byEyeOf(items: readonly ReviewItem[], round: number): ByEye {
  const roots = rootsOf(items, round);
  const looked = items.flatMap((i) => lookedOf(i, roots) ?? []);
  return {
    paths: looked.map((f) => f.path),
    inPart: looked.some((f) => f.wait === "in-part"),
  };
}
