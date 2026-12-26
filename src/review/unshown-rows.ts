// Which files of a review wait on lines no item shows, and how many lines —
// one reading for the card in «Decide», the head's «N lines to look at» and the merge dialog. What waits is the one table
// (./counting.ts `fileWaitOf`); this only collects what it says about `unshown`. A leaf of the review: types and the table.
import { fileWaitOf, rootsOf } from "./counting.js";
import { objectionsByEdit, openObjections, verdictOf } from "./thread.js";
import type { ReviewItem, UnprovenFile, Unshown } from "./types.js";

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
  // In a review made of edits every changed line is an edit's: none is left for a file to show.
  if (roots.byEdit) return out;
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
  if (roots.byEdit) return beyondEdits(items);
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

/** The edits with runs the screen cannot prove, a record per file of the edit: they are decided as the edit is. */
function beyondEdits(items: readonly ReviewItem[]): UnshownFile[] {
  return items.flatMap((item) => {
    const s = item.subject;
    if (s.kind !== "edit" || item.gone !== undefined) return [];
    const notes = (s.notes ?? []).filter((n) => n.beyond);
    return [...new Set(notes.map((n) => n.file))].map((path) => {
      const rows = notes.filter((n) => n.file === path).map(({ file: _, ...row }) => row);
      const accepted = verdictOf(item) === "accepted";
      return { id: item.id, path, rows, lines: unshownLines(rows), accepted };
    });
  });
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

/**
 * Of the places the screen cannot prove (`Readiness.unproven`), those «I checked these N myself» accepts: not the ones with
 * the person's open comment or objection — it is their last word there, and a tick over a list does not take it back. The
 * dialog counts and names these; the keeper accepts these.
 */
export function checkedByTick(
  unproven: readonly UnprovenFile[],
  items: readonly ReviewItem[],
  round: number,
): UnprovenFile[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const objected = objectionsByEdit(items, rootsOf(items, round).ids);
  return unproven.filter(({ id }) => {
    const item = byId.get(id);
    return (
      !!item && verdictOf(item) !== "remark" && !openObjections(item).length && !objected.has(id)
    );
  });
}

/** The runs in files: «3 not provable here». */
export const rowsIn = (files: readonly Pick<UnshownFile, "rows">[]): number =>
  files.reduce((n, f) => n + f.rows.length, 0);
