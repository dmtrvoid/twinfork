// The files of a review the person accepted by
// looking, where the comparison could not or did not see the edit. They hold nothing — the person decided —, but the end card
// and the head name them, so «Review complete» does not pass for «compared». What waits and why stays the one table
// (./counting.ts); a file accepted «without viewing» is not looked at and is not here, nor is the section «Code changed»: its
// pages were compared as they opened.
// The
// files accepted without viewing are named too — «Accepted, not all checked» in place of «Review complete». Which accept is
// one is said here once, and every input that accepts a file without a look writes it the same way (`blindAccept`).
import { type FileWait, fileWaitOf, rootsOf } from "./counting.js";
import { acceptOf, verdictOf } from "./thread.js";
import type { ReviewItem, SayInput } from "./types.js";

/** The note on a file's accept given without looking («Accept without viewing»). */
export const BLIND_ACCEPT_NOTE = "refactoring, nothing on screen";

/** An accept without viewing as every input sends it: a file's button, a group's «Accept all». */
export const blindAccept = (): SayInput => ({ type: "accept", note: BLIND_ACCEPT_NOTE });

export interface ByEye {
  /** Repo-relative paths, the review's order. */
  paths: string[];
  /** Some of them are on a page that was compared, in part: «not compared» would say too little was done. */
  inPart: boolean;
}

/** How a file's standing accept was given — by a look or without viewing — with its path and wait; null — no such accept. */
interface Accepted {
  how: "eye" | "blind";
  path: string;
  wait: FileWait;
}

function acceptedHow(item: ReviewItem, roots: ReturnType<typeof rootsOf>): Accepted | null {
  const s = item.subject;
  if (s.kind !== "file" || item.gone !== undefined || verdictOf(item) !== "accepted") return null;
  const wait = fileWaitOf(s, s.path, roots.files, roots.same);
  if (!wait || wait === "refactoring") return null;
  // The writer side is one too: every input that accepts a file without a look sends `blindAccept()` (the file's button, the
  // group «Unlinked → Accept all»; A takes no file). An accept with no note is read as before: by eye.
  const how = acceptOf(item)?.note === BLIND_ACCEPT_NOTE ? "blind" : "eye";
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
