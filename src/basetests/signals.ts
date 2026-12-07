// What a test file's diff says when there is no report to name tests — the declarations of
// tests (`it(…)`, `test(…)`) the branch removed or added, a test turned off. Pure: a unified diff in, signals out. The
// declaration is read as a line: a call of `it` / `test` (with or without a modifier) that opens with a string.
import { changedLines } from "./diff.js";

/** `it("…"`, `test('…'`, `it.only(\`…\``, `test.each(…)("…"` is not taken: the plain form only. */
const DECLARATION = /^\s*(?:it|test)(?:\.(?:only|concurrent))?\s*\(\s*["'`]/;
/** A test turned off: `.skip(` / `.todo(` on `it` / `test` / `describe`, `xit(` / `xtest(` / `xdescribe(`, or a commented-out test. */
const OFF = [
  /\b(?:it|test|describe)\.(?:skip|todo)\s*\(/,
  /(?:^|[^\w.])x(?:it|test|describe)\s*\(/,
  /^\s*(?:\/\/|#|\*)\s*(?:it|test)\s*\(\s*["'`]/,
];

export interface DiffSignals {
  /** The diff adds a line that turns a test off. */
  skipMark: boolean;
  /** Declarations of tests the diff removes, and adds (each as its line, trimmed). */
  removed: string[];
  added: string[];
  /** The diff changes some line that is not a declaration. */
  inside: boolean;
}

export function diffSignals(diff: string): DiffSignals {
  const out: DiffSignals = { skipMark: false, removed: [], added: [], inside: false };
  // the lines inside the hunks only (`changedLines`): a removed `-- x` is a line of the file, not a header
  for (const { kind, text } of changedLines(diff)) {
    const added = kind === "add";
    if (added && OFF.some((r) => r.test(text))) out.skipMark = true;
    if (DECLARATION.test(text)) (added ? out.added : out.removed).push(text.trim());
    else if (text.trim()) out.inside = true;
  }
  return out;
}

/** No declaration removed or added, something inside changed: the tests kept their names, what they check moved. */
export const sameLines = (d: DiffSignals): boolean =>
  d.removed.length === 0 && d.added.length === 0 && d.inside;

/** More declarations removed than added: a test is gone from the file. */
export const cutOut = (d: DiffSignals): boolean => d.removed.length > d.added.length;
