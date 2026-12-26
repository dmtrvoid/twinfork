// The import graph of the branch's code, as the tests of base read it — who imports a file (mode Affected walks it
// back from the code the branch changed) and which changed files a test reaches (the code shown under «locked», «loosened»).
// Made of the branch map's pieces (`src/branchmap/graph.ts`: the walk of sources, oxc's imports, the resolver) plus what tests
// of Node use and the web map has no need of: `require("…")` with a literal path. The branch map's own graph is not changed.
// Host only — the portal never imports it.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { importsOf, isSource, listSources, MAX_FILES, makeResolver } from "../branchmap/graph.js";

export interface TestsGraph {
  importers(path: string): string[];
  /** The files of `among` that `test` imports, directly or through others. */
  reaches(test: string, among: ReadonlySet<string>): string[];
  /** The tree is larger than the walk of sources takes: Affected cannot be told — the run takes All. */
  capped: boolean;
}

const REQUIRE = /\brequire\s*\(\s*(["'])([^"'`$]+)\1\s*\)/g;

/** The literal paths a file asks of `require` (CommonJS tests). */
export const requiresOf = (source: string): string[] =>
  [...source.matchAll(REQUIRE)].map((m) => m[2] as string);

const posix = (p: string) => p.split(sep).join("/");

/** The files of the tree a file asks for, by paths from its root: outside it and `node_modules` are not followed. */
function wantedBy(
  worktree: string,
  path: string,
  source: string,
  resolver: ReturnType<typeof makeResolver>,
): Set<string> {
  const abs = join(worktree, path);
  const to = new Set<string>();
  for (const spec of [...importsOf(path, source).map((i) => i.spec), ...requiresOf(source)]) {
    const r = resolver.resolveFileSync(abs, spec);
    if (!r.path || !existsSync(r.path)) continue;
    const rel = posix(relative(worktree, r.path));
    if (rel.startsWith("..") || rel.split("/").includes("node_modules")) continue;
    to.add(rel);
  }
  return to;
}

/**
 * The files `entries` run, directly or through others, with their text: read from them on, so a big repository costs what
 * they reach and not all of its files.
 */
export function reachedFrom(dir: string, entries: readonly string[]): Map<string, string> {
  const worktree = realpathSync(dir);
  const resolver = makeResolver();
  const reached = new Map<string, string>();
  const wave = [...entries];
  for (let path = wave.pop(); path !== undefined; path = wave.pop()) {
    if (reached.has(path)) continue;
    let source: string;
    try {
      source = readFileSync(join(worktree, path), "utf8");
    } catch {
      continue;
    }
    reached.set(path, source);
    if (isSource(path)) wave.push(...wantedBy(worktree, path, source, resolver));
  }
  return reached;
}

export function testsGraph(dir: string): TestsGraph {
  const worktree = realpathSync(dir);
  const resolver = makeResolver();
  // the walk counts style files too and stops at its limit: whether it stopped is read before they are dropped
  const walked = listSources(worktree, ".");
  const files = walked.filter(isSource);
  const forward = new Map<string, string[]>();
  const back = new Map<string, Set<string>>();
  for (const path of files) {
    let source: string;
    try {
      source = readFileSync(join(worktree, path), "utf8");
    } catch {
      continue;
    }
    const to = wantedBy(worktree, path, source, resolver);
    forward.set(path, [...to]);
    for (const t of to) {
      const s = back.get(t) ?? new Set<string>();
      s.add(path);
      back.set(t, s);
    }
  }
  return {
    importers: (path) => [...(back.get(path) ?? [])].sort(),
    reaches(test, among) {
      const seen = new Set<string>([test]);
      const found: string[] = [];
      let wave = [test];
      while (wave.length) {
        const next: string[] = [];
        for (const f of wave)
          for (const t of forward.get(f) ?? []) {
            if (seen.has(t)) continue;
            seen.add(t);
            if (among.has(t)) found.push(t);
            next.push(t);
          }
        wave = next;
      }
      return found.sort();
    },
    capped: walked.length >= MAX_FILES,
  };
}
