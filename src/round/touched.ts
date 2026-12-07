// What a round's code touched of the review's items — the «code touched» rule of the «Round N» tab. Pure: the branch map's service gives it the round's diff (the
// branch's commit of the round before → this round's, each hunk named by the function it is in) and each item's code as
// the map knows it; the tab reads the answer.
//
// A precise hit — the item's «↶ Undo» takes its accept back:
// - component: a hunk of the round is inside the component that draws the element (`ElementEntry.code`: its file, the
//   hunk's scope is the component's name);
// - lines: a hunk of the round overlaps the lines of the item's root in the code («data», `root.code`), or is in its
//   function;
// - text: a changed line of the round, in a file credited to the item, says one of the item's texts (whole words).
// Only a file of the item's page changed — `page`: listed folded, never undone in bulk. A file most items are credited to
// (the app's shell, a layout) is `shared`: by itself it touches nothing, the tab's head names it once.

import { wholeWordRe } from "../text/regex.js";

/** One file of the round's diff. */
export interface RoundFile {
  /** Repo-relative path in the branch. */
  path: string;
  /** Lines of this round's commit the change touched; `scope` — the function or component the hunk is in. */
  hunks: Array<{ start: number; lines: number; scope?: string }>;
  /** The round's added and removed lines, trimmed (what a text hit reads). */
  lines: string[];
}

/** A hunk touches lines `from`…`to` of the branch's file; a pure deletion (0 lines) counts as its own line. */
export const hunkOverlaps = (h: RoundFile["hunks"][number], from: number, to: number): boolean =>
  h.start <= to && h.start + Math.max(h.lines, 1) - 1 >= from;

/** An item as the rule reads it. */
export interface TouchItem {
  uid: string;
  /** The component that draws the element, its file in the repo. */
  component?: { file: string; name: string };
  /** The places in the code the item's value comes from (a data item's root and its chain). */
  roots?: Array<{ file: string; line: number; endLine?: number; name?: string }>;
  /** What the item says on screen (`textsOf`, branchmap/link.ts). */
  texts: string[];
  /** The changed files of the branch the map credits the item to (by its page, its code or its text). */
  files: string[];
}

export type Touch =
  | { how: "precise"; by: "component" | "lines" | "text"; file: string; scope?: string }
  | { how: "page"; file: string };

export interface RoundTouch {
  /** Item uid → how the round touched its code; an item the round did not touch is not here. */
  touched: Record<string, Touch>;
  /** Files of the round credited to most items: they mark nothing by themselves. */
  shared: string[];
}

/**
 * A file credited to more than this share of the items (with files) — and to at least `SHARED_MIN` of them — is shared:
 * the app's shell every page loads. Chosen on the demo and on a snapshot of a real project.
 */
export const SHARED_SHARE = 0.5;
export const SHARED_MIN = 4;

export function touchedBy(round: readonly RoundFile[], items: readonly TouchItem[]): RoundTouch {
  const byPath = new Map(round.map((f) => [f.path, f]));
  const shared = sharedFiles(round, items);
  const touched: Record<string, Touch> = {};
  for (const item of items) {
    const hit = preciseHit(item, byPath);
    if (hit) {
      touched[item.uid] = hit;
      continue;
    }
    const file = item.files.find((p) => byPath.has(p) && !shared.has(p));
    if (file) touched[item.uid] = { how: "page", file };
  }
  return { touched, shared: [...shared].sort() };
}

function preciseHit(item: TouchItem, byPath: ReadonlyMap<string, RoundFile>): Touch | undefined {
  const c = item.component;
  const drew = c && byPath.get(c.file);
  if (c && drew?.hunks.some((h) => h.scope === c.name))
    return { how: "precise", by: "component", file: c.file, scope: c.name };
  for (const r of item.roots ?? []) {
    const f = byPath.get(r.file);
    const end = r.endLine ?? r.line;
    const h = f?.hunks.find(
      (h) => (r.name !== undefined && h.scope === r.name) || hunkOverlaps(h, r.line, end),
    );
    if (h)
      return { how: "precise", by: "lines", file: r.file, ...(h.scope ? { scope: h.scope } : {}) };
  }
  if (!item.texts.length) return undefined;
  const words = item.texts.map(wholeWordRe);
  for (const p of item.files) {
    const f = byPath.get(p);
    if (f?.lines.some((l) => words.some((w) => w.test(l))))
      return { how: "precise", by: "text", file: p };
  }
  return undefined;
}

function sharedFiles(round: readonly RoundFile[], items: readonly TouchItem[]): Set<string> {
  const credits = new Map<string, number>();
  let withFiles = 0;
  for (const i of items) {
    if (i.files.length) withFiles++;
    for (const p of new Set(i.files)) credits.set(p, (credits.get(p) ?? 0) + 1);
  }
  const out = new Set<string>();
  for (const f of round) {
    const n = credits.get(f.path) ?? 0;
    if (n >= SHARED_MIN && n > withFiles * SHARED_SHARE) out.add(f.path);
  }
  return out;
}

/** The round's code as the tab's head and its sections read it. */
export interface RoundCode extends RoundTouch {
  /** The round (2, 3, …). */
  n: number;
  /** The branch's commit of the round before: the round is `since..` the map's commit. */
  since: string;
  /** Commits of the branch in the round. */
  commits: number;
}
