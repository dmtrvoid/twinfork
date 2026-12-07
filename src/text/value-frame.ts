// The form a value base says differently keeps from one open to another. «Build 12 · ref a1b2» and
// «Build 12 · ref c3d4» move in the tail only, and «Build 13 · ref e5f6» of the branch moved where base never does: a real
// edit next to the noise. «Ref a1b2», «Ref c3d4» and «Ref n/a»: no such ref base ever said. What moves is judged by what it
// is made of and how long it is; what stands around it, word for word. Not a form of id: nothing is told by its looks alone,
// only against what base itself said. A leaf.

const WORD = /[\p{L}\p{N}]/u;
/** A mark of masking (a time, an id, the version's address): what stood there is not known. */
const MARK = /⟨[^⟩]*⟩/;

const isWord = (c: string | undefined) => c !== undefined && WORD.test(c);

/** The longest start all of `values` share, cut back to an edge of a word: «W2» of W26 and W21 is no frame. */
function sharedStart(values: readonly string[]): string {
  const first = values[0] ?? "";
  let n = 0;
  while (n < first.length && values.every((v) => v[n] === first[n])) n++;
  while (n > 0 && isWord(first[n - 1])) n--;
  return first.slice(0, n);
}

/** The longest end all of `values` share past `from`, cut forward to an edge of a word. */
function sharedEnd(values: readonly string[], from: number): string {
  const first = values[0] ?? "";
  const room = Math.min(...values.map((v) => v.length - from));
  let n = 0;
  while (n < room && values.every((v) => v[v.length - 1 - n] === first[first.length - 1 - n])) n++;
  while (n > 0 && isWord(first[first.length - n])) n--;
  return n ? first.slice(-n) : "";
}

/** What a moving part is made of: digits, small and capital letters, spaces. Signs vary in any token: they say nothing. */
const madeOf = (s: string): string[] => {
  const out: string[] = [];
  if (/\p{N}/u.test(s)) out.push("digit");
  if (/\p{Ll}/u.test(s)) out.push("lower");
  if (/\p{Lu}/u.test(s)) out.push("upper");
  if (/\s/.test(s)) out.push("space");
  return out;
};

/**
 * `value` is what `seen` (the values base said at one place, at least two different) would say: it keeps the words they share
 * at the start and the end, and what moves is of what theirs is made of and not far from their length. Being one of them, it
 * fits. A mask in any of them: what stood there is not known, only the frame is read.
 */
export function fitsFrame(value: string, seen: readonly string[]): boolean {
  if (seen.includes(value)) return true;
  const start = sharedStart(seen);
  const end = sharedEnd(seen, start.length);
  if (value.length < start.length + end.length) return false;
  if (!value.startsWith(start) || !value.endsWith(end)) return false;
  if (MARK.test(value) || seen.some((v) => MARK.test(v))) return true;
  const middle = (s: string) => s.slice(start.length, s.length - end.length);
  const moving = seen.map(middle);
  const here = middle(value);
  const shortest = Math.min(...moving.map((m) => m.length));
  const longest = Math.max(...moving.map((m) => m.length));
  if (here.length < shortest / 2 || here.length > longest * 2) return false;
  const known = new Set(moving.flatMap(madeOf));
  return madeOf(here).every((k) => known.has(k));
}
