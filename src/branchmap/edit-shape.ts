// What differs between two versions of one changed line (edit-touches.ts).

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
