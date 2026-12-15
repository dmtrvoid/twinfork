// Which of two versions of the package is newer. A leaf: just `x.y.z` and `x.y.z-pre.N` — the forms
// the package is published in; anything else is "not comparable" (never newer, so never offered).

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** `a` is newer than `b` (a release is newer than its own pre-releases). Not a version at all: false. */
export function isNewer(a: string, b: string): boolean {
  const x = VERSION.exec(a);
  const y = VERSION.exec(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return d > 0;
  }
  const pa = x[4];
  const pb = y[4];
  if (pa === pb) return false;
  if (pa === undefined) return true;
  if (pb === undefined) return false;
  return comparePre(pa, pb) > 0;
}

/** Dot-separated identifiers: numbers by value and below words, words by letters, the shorter list below the longer. */
function comparePre(a: string, b: string): number {
  const x = a.split(".");
  const y = b.split(".");
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i];
    const q = y[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) {
      if (Number(p) !== Number(q)) return Number(p) - Number(q);
    } else if (pn !== qn) {
      return pn ? -1 : 1;
    } else if (p !== q) {
      return p < q ? -1 : 1;
    }
  }
  return 0;
}
