// What of a changed text the lens rings in each version: the words that differ, not the whole element — «Slots Hol» → «Slots Hol
// fórmula · TODO» rings «fórmula · TODO» in the branch and puts a caret after «Slots Hol» in base. A pure function of the
// two texts as the snapshot keeps them; the agent finds the piece in its live element (agent/text-marks.ts).
import { wordSpan } from "./fold-edit.js";

/** The piece of one version's text to ring: `find` right after `after` (the words before it, as context); `find` "" — a caret. */
export interface TextMark {
  after: string;
  find: string;
}

/** Each version's piece of one change of text. */
export type TextMarks = { base: TextMark; branch: TextMark };

/** A fragment of a long text (`fragmentsAround`) starts and ends with «…»: no character of the live text. */
const uncut = (s: string): string => s.replace(/^…/, "").replace(/…$/, "");

/**
 * Each version's piece: the words between what both texts start and end with (`wordSpan`). Whitespace at the piece's
 * edges goes to the context (a ring round a space says nothing). Null — the texts are the same, or a version has no text
 * to ring in.
 */
export function textMarks(before: string, after: string): TextMarks | null {
  if (before === after) return null;
  const { x, y, from, to } = wordSpan(uncut(before), uncut(after));
  const mark = (w: string[]): TextMark => {
    const head = w.slice(0, from).join("");
    const piece = w.slice(from, w.length - to).join("");
    const lead = piece.length - piece.trimStart().length;
    return { after: head + piece.slice(0, lead), find: piece.trim() };
  };
  const base = mark(x);
  const branch = mark(y);
  // A text gone to nothing, or come from nothing: the element is the change — its own ring says it.
  if (!before.trim() || !after.trim() || (!base.find && !branch.find)) return null;
  return { base, branch };
}
