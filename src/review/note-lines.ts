// The lines of a change a comment is about (`NoteLines`): taken when the person presses their numbers, and found again in the
// next round. The branch's new commit may move them, change them or take them out: they are known by their text, never by the
// number alone, so the card never points at lines the person did not mean. Pure.

import { fnv } from "../reasons/key.js";
import type { Fragment } from "../reasons/types.js";
import type { LinesAt, NoteLines } from "./types.js";

/** The first line is kept to be said, not to be compared. */
const FIRST = 160;

type Side = NoteLines["side"];
type Pieces = readonly Fragment[];

/** The changed lines of a piece on one side, without their sign, and the number of the first. */
function sideOf(f: Fragment, side: Side): { from: number; text: string[] } {
  const sign = side === "branch" ? "+" : "-";
  return {
    from: side === "branch" ? f.start : f.oldStart,
    text: f.lines.filter((l) => l.startsWith(sign)).map((l) => l.slice(1)),
  };
}

const digestOf = (text: readonly string[]): string => fnv(text.join("\n"));

/** The lines `from`..`to` of a file as a comment keeps them; null — not all of them are changed lines of one piece. */
export function noteLines(at: LinesAt, pieces: Pieces): NoteLines | null {
  const { file, side, from, to } = at;
  if (to < from) return null;
  for (const f of pieces) {
    if (f.file !== file) continue;
    const own = sideOf(f, side);
    const text = own.text.slice(from - own.from, to - own.from + 1);
    if (from < own.from || text.length !== to - from + 1) continue;
    return { file, side, from, to, first: (text[0] ?? "").slice(0, FIRST), digest: digestOf(text) };
  }
  return null;
}

/**
 * Where those lines are in a later round: the same text in the same file, when it stands there once. Null — they were
 * changed, taken out, or stand in several places alike, and which are meant is not known. Of the round they were taken in the
 * numbers are right as they are: not asked here.
 */
export function linesNow(lines: NoteLines, pieces: Pieces): Pick<NoteLines, "from" | "to"> | null {
  const n = lines.to - lines.from + 1;
  const found: number[] = [];
  for (const f of pieces) {
    if (f.file !== lines.file) continue;
    const { from, text } = sideOf(f, lines.side);
    for (let i = 0; i + n <= text.length; i++) {
      if ((text[i] ?? "").slice(0, FIRST) !== lines.first) continue;
      if (digestOf(text.slice(i, i + n)) === lines.digest) found.push(from + i);
    }
  }
  const at = found.length === 1 ? found[0] : undefined;
  return at === undefined ? null : { from: at, to: at + n - 1 };
}
