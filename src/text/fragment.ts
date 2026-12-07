// A piece of two long texts around the place where they first differ
// («…pay within 30 days of the…» against «…pay within 14 days of the…»). The same piece of
// both, so a person reads one phrase twice with the edit in it. Pure; a leaf of src/text (the agent bundles it).

/** Characters before the first difference the piece starts at, as far as a word allows. */
const BEFORE = 12;
/** Characters from the first difference the piece goes on for, as far as a word allows. */
const SPAN = 16;
/** How far back a word's start is looked for: a text without spaces is cut where it is, not at its beginning. */
const WORD_LOOK = 20;
/** Characters a piece goes on for past the difference at least: a word's start can stand further back than `SPAN`. */
const PAST = 4;

const gap = (c: string | undefined) => c === undefined || c === " ";

/** The start of the word `i` is in (or at), within `WORD_LOOK` characters; else `i` itself. */
function wordStart(s: string, i: number): number {
  for (let j = i; j >= 0 && i - j <= WORD_LOOK; j--) if (gap(s[j - 1])) return j;
  return i;
}

/** The first character after `from` that starts a word; none — the end. */
function nextWord(s: string, from: number): number {
  const sp = s.indexOf(" ", from);
  return sp < 0 ? s.length : sp + 1;
}

/** The end of a piece of `s` that goes on from `at` for about `SPAN` characters, whole words, and past `diff` always. */
function pieceEnd(s: string, at: number, diff: number): number {
  const to = Math.max(at + SPAN, diff + PAST);
  if (to >= s.length) return s.length;
  if (gap(s[to])) return to;
  // In a word: the piece ends before it, unless that would leave the difference out.
  for (let j = to; j > diff; j--) if (s[j] === " ") return j;
  return to;
}

/** The index the two strings first differ at; their common length when one is the beginning of the other. */
function firstDifference(x: string, y: string): number {
  let i = 0;
  const n = Math.min(x.length, y.length);
  while (i < n && x.charCodeAt(i) === y.charCodeAt(i)) i++;
  // Not in the middle of a character made of two code units.
  const c = x.charCodeAt(i);
  return i > 0 && c >= 0xdc00 && c <= 0xdfff ? i - 1 : i;
}

/**
 * The same piece of two different texts around their first difference: a few words before it (the word it is in
 * whole), then each text's own words for a while after — «…pay within 30 days of the…» and «…pay within 14 days of
 * the…». An ellipsis stands where the text goes on. The texts must differ.
 */
export function fragmentsAround(x: string, y: string): { before: string; after: string } {
  const diff = firstDifference(x, y);
  const at = wordStart(x, diff);
  let from = Math.max(0, at - BEFORE);
  // Whole words: a start in the middle of one moves on to the next. None before the difference (a URL, a text without
  // spaces): cut where it is, so the piece still says what stands before the difference.
  if (from > 0 && !gap(x[from - 1])) {
    const next = nextWord(x, from);
    if (next <= at) from = next;
  }
  const piece = (s: string) => {
    const to = pieceEnd(s, at, diff);
    return `${from > 0 ? "…" : ""}${s.slice(from, to)}${to < s.length ? "…" : ""}`;
  };
  return { before: piece(x), after: piece(y) };
}
