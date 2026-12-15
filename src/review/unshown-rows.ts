// Which files of a review wait on lines no item shows, and how many lines —
// one reading for the card in «Decide», the head's «N lines to look at» and the merge dialog. What waits is the one table
// (./counting.ts `fileWaitOf`); this only collects what it says about `unshown`. A leaf of the review: types and the table.
import { fileWaitOf, rootsOf } from "./counting.js";
import { verdictOf } from "./thread.js";
import type { ReviewItem, Unshown } from "./types.js";

/** A file of the review with lines no item shows. */
export interface UnshownFile {
  /** The review item of the file (`file␟<path>`). */
  id: string;
  path: string;
  rows: Unshown[];
  /** The lines in all its rows. */
  lines: number;
  /** The person decided on it (a look): it holds nothing now. */
  accepted: boolean;
}

/** The lines in a run of rows. */
export const unshownLines = (rows: readonly Unshown[]): number =>
  rows.reduce((n, r) => n + (r.end - r.line + 1), 0);

/** The files with lines no item shows, in the review's order, accepted ones too; `round` — the going round (`rootsOf`). */
export function unshownFilesOf(items: readonly ReviewItem[], round: number): UnshownFile[] {
  const roots = rootsOf(items, round);
  const out: UnshownFile[] = [];
  for (const item of items) {
    const s = item.subject;
    if (s.kind !== "file" || item.gone !== undefined || !s.unshown?.length) continue;
    if (fileWaitOf(s, s.path, roots.files, roots.same) !== "unshown") continue;
    out.push({
      id: item.id,
      path: s.path,
      rows: s.unshown,
      lines: unshownLines(s.unshown),
      accepted: verdictOf(item) === "accepted",
    });
  }
  return out;
}

/**
 * The files that wait by their place (not checked, behind an action, may not have run) with runs the screen cannot prove
 * (`FileSubject.beyond`) — as `UnshownFile`s of those runs, so «N not provable here» and the merge dialog read them as the
 * others. A file that waits by its unshown lines has them on its rows already: not here.
 */
export function beyondFilesOf(items: readonly ReviewItem[], round: number): UnshownFile[] {
  const roots = rootsOf(items, round);
  const out: UnshownFile[] = [];
  for (const item of items) {
    const s = item.subject;
    if (s.kind !== "file" || item.gone !== undefined || !s.beyond?.length) continue;
    const wait = fileWaitOf(s, s.path, roots.files, roots.same);
    if (wait === null || wait === "unshown") continue;
    out.push({
      id: item.id,
      path: s.path,
      rows: s.beyond,
      lines: unshownLines(s.beyond),
      accepted: verdictOf(item) === "accepted",
    });
  }
  return out;
}

/** The lines of the files not yet decided: the head's «N lines to look at». */
export const openUnshownLines = (files: readonly UnshownFile[]): number =>
  files.filter((f) => !f.accepted).reduce((n, f) => n + f.lines, 0);

/**
 * The files not yet decided cut to their runs the screen cannot prove (`Unshown.beyond`), those without one left out: the
 * head's «N not provable here» counts their rows, the merge dialog names them first.
 */
export function openBeyond(files: readonly UnshownFile[]): UnshownFile[] {
  return files.flatMap((f) => {
    const rows = f.accepted ? [] : f.rows.filter((r) => r.beyond);
    return rows.length ? [{ ...f, rows, lines: unshownLines(rows) }] : [];
  });
}

/** The runs in files: «3 not provable here». */
export const rowsIn = (files: readonly Pick<UnshownFile, "rows">[]): number =>
  files.reduce((n, f) => n + f.rows.length, 0);
