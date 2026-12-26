// The comments on a change of the list as the panel shows them: the word of the change's row, and where the lines a comment is on
// stand now. Which change a comment is on — review/changes.ts, one rule for the keeper and the panel. Pure.

import type { Fragment } from "../../../../reasons/types.js";
import { linesNow, noteLines } from "../../../../review/note-lines.js";
import { type Said, saidOf } from "../../../../review/notes.js";
import type { BranchNote, LinesAt, NoteLines, Round } from "../../../../review/types.js";

/**
 * What the row of a change says of the comments on it and on its parts (`notes` — each one's): where any of them waits for the
 * person, that; else what the agent has.
 */
export function rowSaid(
  notes: readonly (readonly BranchNote[])[],
  rounds: readonly Round[],
): Said | null {
  const said = notes.flatMap((n) => saidOf(n, rounds) ?? []);
  return said.find((s) => s.turn === "person") ?? said.at(-1) ?? null;
}

/**
 * The lines a comment is on, as the branch has them now; `moved` — they are not there as they were: the numbers are the old
 * ones and point at nothing. `same` — the comment was written in this very round.
 */
export function linesAt(
  lines: NoteLines,
  pieces: readonly Fragment[],
  same: boolean,
): { lines: Omit<LinesAt, "file">; moved: boolean } {
  if (same && noteLines(lines, pieces)?.digest === lines.digest) return { lines, moved: false };
  const at = linesNow(lines, pieces);
  return at ? { lines: { side: lines.side, ...at }, moved: false } : { lines, moved: true };
}
