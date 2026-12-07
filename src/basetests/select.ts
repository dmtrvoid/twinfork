// Which test files are «tests of base» for a branch — the files the branch
// changed or deleted whose path looks like a test's. Pure: paths and a diff's name-status in, files out.
import { parseNumstat } from "../branchmap/diff.js";
import { matchesAny } from "./glob.js";
import type { ChangedCode } from "./types.js";

/** The default templates: `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.go`/`*_test.py`, and anything under `tests/`, `test/`, `__tests__/`. */
const TEST_DIRS = new Set(["tests", "test", "__tests__"]);
export function isTestFile(path: string): boolean {
  const parts = path.split("/");
  const base = parts[parts.length - 1] ?? "";
  if (parts.slice(0, -1).some((p) => TEST_DIRS.has(p))) return true;
  return (
    /\.(test|spec)\.[^./]+$/.test(base) ||
    /^test_.+\.py$/.test(base) ||
    /_test\.(go|py)$/.test(base)
  );
}

export type NameStatus = { status: "A" | "M" | "D"; path: string };

/**
 * `git diff --name-status -z --no-renames --diff-filter=AMD base tip`: NUL-separated status and path pairs. With no renames
 * a moved file is a delete and an add: the moved test is «deleted», honestly — the file it was is gone from the branch (and
 * the new one is «new»).
 */
export function parseNameStatus(z: string): NameStatus[] {
  const t = z.split("\0");
  const out: NameStatus[] = [];
  for (let i = 0; i + 1 < t.length; i += 2) {
    const status = t[i]?.[0];
    const path = t[i + 1];
    if ((status === "A" || status === "M" || status === "D") && path) out.push({ status, path });
  }
  return out;
}

/** The changed files that look like tests and are excluded (e2e specs): said «not run, not checked». */
export const excludedTests = (changed: NameStatus[], exclude: readonly string[]): string[] =>
  exclude.length
    ? changed.filter((c) => isTestFile(c.path) && matchesAny(c.path, exclude)).map((c) => c.path)
    : [];

/** At most this many files of other code are named under an item. */
export const KEPT_CODE = 8;

/**
 * `git diff --numstat -z --no-renames base tip` (read by the branch map's `parseNumstat`): the files that are not tests, as many
 * as `KEPT_CODE`, the biggest change first.
 */
export function codeChanged(numstatZ: string): ChangedCode[] {
  return parseNumstat(numstatZ)
    .filter((f) => !isTestFile(f.path))
    .map(({ path, added, removed }) => ({ path, added, removed }))
    .sort((a, b) => b.added + b.removed - (a.added + a.removed))
    .slice(0, KEPT_CODE);
}
