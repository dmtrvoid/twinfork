// Code changes with no visible effect: one edit made in many files — a moved import
// path, a renamed helper — is one line of the panel's quiet block, «Same edit in N files». A file's edit has a
// shape when every changed line was replaced by one line that differs from it the same way as in other files: word
// by word where both lines have as many words (a renamed name, however often a line says it), else by the part
// between the common start and end (a path, whose depth differs from file to file).
import type { DiffFile, EditShape, MapFile } from "./types.js";

/** More different replacements than this in one file is not one edit. */
const MAX_REPLACEMENTS = 4;
/** Characters kept on each side of the change in the line shown. */
const CONTEXT = 10;

/** The part of `a` and `b` that differs: what is left once the common start and end are cut. */
export function middles(a: string, b: string): { start: number; old: string; now: string } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  return { start, old: a.slice(start, a.length - end), now: b.slice(start, b.length - end) };
}

/**
 * A relative path's «../../», names, runs of spaces and single other characters: what a line is compared by, word by
 * word. The path's start is one word, so «../lib» and «../../lib» are compared alike.
 */
const words = (line: string): string[] => line.match(/(?:\.\.?\/)+|[\w$]+|\s+|[^\w$\s]/g) ?? [];

/**
 * The words two lines of as many words differ in, each pair once, and where the first is; null — the lines are not
 * of as many words.
 */
function wordPairs(a: string, b: string): { start: number; pairs: string[] } | null {
  const wa = words(a);
  const wb = words(b);
  if (wa.length !== wb.length) return null;
  const pairs = new Set<string>();
  let start = -1;
  let at = 0;
  wa.forEach((w, i) => {
    if (w !== wb[i]) {
      pairs.add(`${relative(w)}␟${relative(wb[i] ?? "")}`);
      if (start < 0) start = at;
    }
    at += w.length;
  });
  return { start: Math.max(0, start), pairs: [...pairs] };
}

/** «../../», «./», «..» — a relative path's depth differs from file to file, the edit does not. */
const relative = (s: string): string => s.replace(/(?:\.\.?\/)*\.\.?(?=\/|$)/g, "..");

/** The replacements of one changed line and where the change starts. */
function replaced(a: string, b: string): { start: number; pairs: string[] } {
  const byWord = wordPairs(a, b);
  if (byWord) return byWord;
  const m = middles(a, b);
  return { start: m.start, pairs: [`${relative(m.old)}␟${relative(m.now)}`] };
}

/** `line` from a little before the change to its end: «…e } from "../../lib/money.js";». */
function around(line: string, start: number): string {
  const from = Math.max(0, start - CONTEXT);
  return `${from > 0 ? "…" : ""}${line.slice(from)}`;
}

export function editShape(f: Pick<DiffFile, "plus" | "minus">): EditShape | null {
  const { minus, plus } = f;
  if (!minus.length || minus.length !== plus.length) return null;
  const replacements = new Set<string>();
  let sample: EditShape | null = null;
  for (let i = 0; i < minus.length; i++) {
    const a = minus[i] ?? "";
    const b = plus[i] ?? "";
    if (a === b) continue;
    const r = replaced(a, b);
    for (const p of r.pairs) replacements.add(p);
    if (replacements.size > MAX_REPLACEMENTS) return null;
    sample ??= { key: "", minus: around(a, r.start), plus: around(b, r.start) };
  }
  if (!sample) return null;
  return { ...sample, key: [...replacements].sort().join("\n") };
}

/** An edit shared by this many files is one line of the quiet block. */
export const SAME_EDIT_MIN = 3;

/** The files of one edit (`SAME_EDIT_MIN` or more, the biggest first), and the rest in their order. */
export function byEdit<F extends Pick<MapFile, "edit">>(
  files: readonly F[],
): { same: F[][]; other: F[] } {
  const groups = new Map<string, F[]>();
  for (const f of files) {
    if (!f.edit) continue;
    groups.set(f.edit.key, [...(groups.get(f.edit.key) ?? []), f]);
  }
  const same = [...groups.values()]
    .filter((g) => g.length >= SAME_EDIT_MIN)
    .sort((a, b) => b.length - a.length);
  const inSame = new Set(same.flat());
  return { same, other: files.filter((f) => !inSame.has(f)) };
}
