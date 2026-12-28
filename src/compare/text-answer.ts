// The text a version's server answered a scenario's request with (`llms.txt`, `robots.txt`, a feed): what the two versions wrote
// otherwise, line by line. No page shows it, and the comparison of answers reads JSON alone: this is what the person is shown. Pure.
import { normText } from "../text/normalize.js";
import type { Side } from "../types.js";

/** An answer longer than this is not carried from the page, nor compared. */
export const TEXT_ANSWER_MAX = 1_000_000;
/** The differing lines the person is shown; the rest are only counted. */
const ROWS_MAX = 200;
/** The words kept beside what differs in a long line. */
const BESIDE = 90;
/** The middle, between what is alike at both ends, is aligned up to this many pairs of lines; past it, line by its number. */
const ALIGN_MAX = 4_000_000;

/** Text a person reads as it is: no page (its words are on screen, its markup is noise), no JSON (compared by its fields). */
export const isPlainText = (contentType: string): boolean =>
  /^(?:text\/(?!html\b|event-stream\b|javascript\b|css\b)|application\/(?:[\w.+-]+\+)?xml\b(?<!xhtml\+xml))/i.test(
    contentType.trim(),
  );

/** One line of one version: its number, and its text about what differs in it. */
export interface TextLine {
  n: number;
  before: string;
  differs: string;
  after: string;
}

export type TextRow =
  | { is: "alike"; lines: number }
  /** null — that version has no such line. */
  | { is: "differs"; base: TextLine | null; branch: TextLine | null };

export interface TextDiff {
  /** The request, as the step names it: its path. */
  path: string;
  /** How many lines differ, those past `rows` too. */
  lines: number;
  rows: TextRow[];
}

/** An address of this machine is each version's own; a moment moves by itself (`normText`). */
export const sameLine = (line: string): string =>
  normText(
    line.replace(/\b(?:localhost|127\.0\.0\.1):\d+/g, "localhost"),
    Number.POSITIVE_INFINITY,
  );

const linesOf = (text: string): string[] => text.replace(/\r?\n$/, "").split(/\r?\n/);

/** The pairs of lines alike between the two lists, in order. */
function alikeIn(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  if (!a.length || !b.length) return [];
  if (a.length * b.length > ALIGN_MAX)
    return a.flatMap((x, i): Array<[number, number]> => (x === b[i] ? [[i, i]] : []));
  const w = b.length + 1;
  const len = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      len[i * w + j] =
        a[i] === b[j]
          ? (len[(i + 1) * w + j + 1] ?? 0) + 1
          : Math.max(len[(i + 1) * w + j] ?? 0, len[i * w + j + 1] ?? 0);
  const out: Array<[number, number]> = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if ((len[(i + 1) * w + j] ?? 0) >= (len[i * w + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

/** What differs between two lines, by whole words; one alone differs whole. */
function marked(n: number, line: string, other: string | undefined): TextLine {
  if (other === undefined) return cut(n, "", line, "");
  const [a, b] = [line, other].map((s) => s.split(/(\s+)/)) as [string[], string[]];
  const most = Math.min(a.length, b.length);
  let from = 0;
  while (from < most && a[from] === b[from]) from++;
  let end = 0;
  while (end < most - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const to = a.length - end;
  return cut(n, a.slice(0, from).join(""), a.slice(from, to).join(""), a.slice(to).join(""));
}

function cut(n: number, before: string, differs: string, after: string): TextLine {
  return {
    n,
    before: before.length > BESIDE ? `… ${before.slice(-BESIDE).replace(/^\S*\s+/, "")}` : before,
    differs: differs.length > BESIDE * 4 ? `${differs.slice(0, BESIDE * 4)}…` : differs,
    after: after.length > BESIDE ? `${after.slice(0, BESIDE).replace(/\s+\S*$/, "")} …` : after,
  };
}

/** What the two versions answered `path` with otherwise; null — nothing. `same` — a line as it is compared. */
export function textDiff(
  path: string,
  texts: Record<Side, string>,
  same: (line: string) => string = sameLine,
): TextDiff | null {
  // No text is no line, not an empty one.
  const base = texts.base ? linesOf(texts.base) : [];
  const branch = texts.branch ? linesOf(texts.branch) : [];
  const [a, b] = [base.map(same), branch.map(same)];
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  const [endA, endB] = [a.length - end, b.length - end];
  if (from === endA && from === endB) return null;

  const rows: TextRow[] = [];
  let alike = from;
  let lines = 0;
  const differ = (i: number, toI: number, j: number, toJ: number) => {
    for (; i < toI || j < toJ; i++, j++) {
      lines += 1;
      if (lines > ROWS_MAX) continue;
      if (alike) rows.push({ is: "alike", lines: alike });
      alike = 0;
      const [x, y] = [i < toI ? base[i] : undefined, j < toJ ? branch[j] : undefined];
      rows.push({
        is: "differs",
        base: x === undefined ? null : marked(i + 1, x, y),
        branch: y === undefined ? null : marked(j + 1, y, x),
      });
    }
  };
  let [i, j] = [from, from];
  for (const [x, y] of alikeIn(a.slice(from, endA), b.slice(from, endB))) {
    differ(i, from + x, j, from + y);
    [i, j] = [from + x + 1, from + y + 1];
    alike += 1;
  }
  differ(i, endA, j, endB);
  alike += end;
  if (alike && lines <= ROWS_MAX) rows.push({ is: "alike", lines: alike });
  return { path, lines, rows };
}
