// What a row of a fold did to its value, and which rows of a fold did something else. The pairs before → after say little: «Line 20 → Line 20 shipped» and «Line 40 → Line
// 40 shipped» are two pairs and one edit; `editOf` says the edit. Pure; the fold is diff.ts's.

interface Num {
  /** The words around the number: only numbers in the same words compare. */
  around: string;
  value: number;
  decimals: number;
}

/** A value that is one number in words: «$1,204.50», «16.3%», «Line 20»; null — anything else. */
function numberIn(s: string): Num | null {
  const m = /^(\D*?)(-?\d[\d,]*)(\.\d+)?(\D*)$/.exec(s);
  if (!m) return null;
  const fraction = m[3] ?? "";
  return {
    around: `${m[1]}\u0000${m[4]}`,
    value: Number(`${(m[2] ?? "").replaceAll(",", "")}${fraction}`),
    decimals: Math.max(0, fraction.length - 1),
  };
}

/** `b` is `a` said with fewer digits: within half a unit of `b`, and `a` itself was rounded to half of its own. */
function isRounded(a: Num, b: Num): boolean {
  if (b.decimals >= a.decimals) return false;
  const half = (decimals: number) => 0.5 * 10 ** -decimals;
  return Math.abs(a.value - b.value) <= half(b.decimals) + half(a.decimals) + 1e-9;
}

/** Whitespace, a run of letters and digits, or one other character: the pieces join back into the text exactly. */
const WORDS = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;

/**
 * Two texts by words, and how many words both start (`from`) and end (`to`) with: what lies between is the edit — for
 * telling edits apart (`editOf`) and for the words the lens rings (`textMarks`).
 */
export function wordSpan(
  before: string,
  after: string,
): { x: string[]; y: string[]; from: number; to: number } {
  const x = before.match(WORDS) ?? [];
  const y = after.match(WORDS) ?? [];
  let from = 0;
  while (from < x.length && from < y.length && x[from] === y[from]) from++;
  let to = 0;
  while (to < x.length - from && to < y.length - from && x.at(-1 - to) === y.at(-1 - to)) to++;
  return { x, y, from, to };
}

/**
 * What the edit did, for telling edits apart: what it took away and put in, by words — a word added before «nick» and
 * before «bob» is one edit, by letters it would not be. Numbers have no such part: two sums that end alike are not one
 * edit, so a number is its pair — unless it was rounded: the one rule that makes different pairs of numbers one edit.
 */
export function editOf(before: string, after: string): string {
  const a = numberIn(before);
  const b = numberIn(after);
  if (a && b && a.around === b.around) return isRounded(a, b) ? "rounded" : `${before}→${after}`;
  const { x, y, from, to } = wordSpan(before, after);
  return `${x.slice(from, x.length - to).join("")}→${y.slice(from, y.length - to).join("")}`;
}

/**
 * The threshold: the rows of other edits are odd when they are at most a
 * quarter of the rows (one row at least) and of at most `ODD_EDITS_MAX` edits. More than that is a list that changed
 * in many ways, and an item per row would bury the list.
 */
const ODD_SHARE = 1 / 4;
const ODD_EDITS_MAX = 3;

/**
 * The rows by what they did, the main edit first, when one edit of two rows or more stands against a few odd rows.
 * Otherwise the rows are one part: all different (ten sums) or of like size (five and five), nothing is odd there.
 */
export function splitOff<T>(rows: T[], edit: (row: T) => string): T[][] {
  const by = new Map<string, T[]>();
  for (const r of rows) {
    const k = edit(r);
    const had = by.get(k);
    if (had) had.push(r);
    else by.set(k, [r]);
  }
  const parts = [...by.values()].sort((p, q) => q.length - p.length);
  const main = parts[0]?.length ?? 0;
  const odd = rows.length - main;
  const few = odd <= Math.max(1, Math.floor(rows.length * ODD_SHARE));
  return odd && main >= 2 && parts.length - 1 <= ODD_EDITS_MAX && few ? parts : [rows];
}
