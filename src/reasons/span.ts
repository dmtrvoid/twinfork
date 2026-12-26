// What a piece of the diff is, asked here once for every place that names one: the places only pick their words. A piece
// with no changed lines has numbers that are no range, and a place that forgets it prints «1-0». Pure.
import type { Fragment } from "./types.js";

export type Span =
  /** No changed line — a binary, a rename or a mode alone, an empty file: the file is all there is to say. */
  | { is: "file"; added: boolean }
  /** A new file, its text one piece. */
  | { is: "new" }
  /** Lines `start`–`end` of the branch's file. */
  | { is: "lines"; start: number; end: number }
  /** Only removed: base's lines `oldStart`–`oldEnd`, which stood before the line `start` of the branch's file. */
  | { is: "removed"; start: number; oldStart: number; oldEnd: number };

export function spanOf({ added, start, end, oldStart, oldEnd, lines }: Fragment): Span {
  if (!lines.length) return { is: "file", added };
  if (added) return { is: "new" };
  return end >= start ? { is: "lines", start, end } : { is: "removed", start, oldStart, oldEnd };
}
