// Which unit-test files a run takes. Two modes: **All** — every test file of the branch (and
// the ones it deleted, base's version), the default; **Affected** — the test files the branch changed, deleted or added, and
// the ones that reach code the branch changed through imports, each with why it is taken (the chain of imports). `exclude`
// (e2e specs: their runner is not the unit command) is out of both. Pure: paths, a name-status and the importers of a file in;
// the files to run out. The import graph itself is the host's (`src/branchmap/graph.ts`, oxc) — read by `affectedGraph`.
import { matchesAny } from "./glob.js";
import { isTestFile } from "./select.js";
import type { ChangedTestFile, TestsMode, Why } from "./types.js";

export type { TestsMode, Why };

export interface PickedTest {
  path: string;
  change: ChangedTestFile["change"];
  why: Why;
}

export interface Pick {
  mode: TestsMode;
  /** Every file of the branch's tree (repo-relative), from which the test files are taken. */
  tree: readonly string[];
  /** What the branch changed against base: status and path (`A` added, `M` modified, `D` deleted). */
  changed: ReadonlyArray<{ status: "A" | "M" | "D"; path: string }>;
  /** `test.exclude`: patterns of files that are not unit tests (e2e specs). */
  exclude: readonly string[];
  /** The files that import `path` (the reverse edges of the graph); only asked in mode Affected. */
  importers?: (path: string) => readonly string[];
}

/** The test files of a mode, in a stable order: what the branch did to them first (changed, deleted, new), then the rest. */
export function pickTests(p: Pick): PickedTest[] {
  const isUnit = (path: string) => isTestFile(path) && !matchesAny(path, p.exclude);
  const out: PickedTest[] = [];
  const taken = new Set<string>();
  const take = (t: PickedTest) => {
    if (taken.has(t.path)) return;
    taken.add(t.path);
    out.push(t);
  };
  for (const c of p.changed) {
    if (!isUnit(c.path)) continue;
    if (c.status === "M") take({ path: c.path, change: "modified", why: { kind: "changed" } });
    else if (c.status === "D") take({ path: c.path, change: "deleted", why: { kind: "deleted" } });
    else take({ path: c.path, change: "added", why: { kind: "new" } });
  }
  if (p.mode === "all") {
    for (const path of [...p.tree].sort())
      if (isUnit(path)) take({ path, change: "untouched", why: { kind: "all" } });
    return out;
  }
  const code = p.changed.filter((c) => !isTestFile(c.path)).map((c) => c.path);
  for (const [path, chain] of reaching(code, p.importers ?? (() => []), isUnit))
    take({ path, change: "untouched", why: { kind: "imports", chain } });
  return out;
}

/**
 * The test files that import, directly or through other files, one of `from`: a walk back along the importers from all of
 * `from` at once, so each file's chain is a shortest one (the test itself first, the changed file last). Sorted by path.
 */
export function reaching(
  from: readonly string[],
  importers: (path: string) => readonly string[],
  isTest: (path: string) => boolean,
): Map<string, string[]> {
  const next = new Map<string, string>(); // a file → the file it imports on the way to `from`
  const seen = new Set(from);
  let wave = [...new Set(from)];
  const found = new Map<string, string[]>();
  while (wave.length) {
    const after: string[] = [];
    for (const f of wave) {
      for (const by of [...importers(f)].sort()) {
        if (seen.has(by)) continue;
        seen.add(by);
        next.set(by, f);
        if (isTest(by)) {
          const chain = [by];
          for (let at = f; ; ) {
            chain.push(at);
            const n = next.get(at);
            if (!n) break;
            at = n;
          }
          found.set(by, chain);
        }
        // a test file imported by another (a shared helper named like a test) still leads further
        after.push(by);
      }
    }
    wave = after;
  }
  return new Map([...found].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
