// A file credited to the
// items of its page is judged through them — but only as far as they show it. Each changed line of such a file is shown by an
// item when the item's own text is in it (`said`) or when it lies in the code that draws the item's element (the component its
// React facts name, `ElementEntry.code`). The rest — «no item shows» — waits for the person, one card per run of lines.
// Pure: the keeper reads the lines (what runs, the component's body, the address parameter) and hands them in (`LineFacts`);
// the review keeps the result on the file (`FileSubject.unshown`, counting.ts `fileWait`).
import type { Entry } from "../compare/list.js";
import { isElement } from "../compare/one-change.js";
import type { Beyond } from "../review/types.js";
import { servedFile } from "../text/folders.js";
import { wholeWordRe } from "../text/regex.js";
import { MAX_TEXT } from "./edit-touches.js";
import { inComponent, textsOf } from "./link.js";
import type { BranchMap, MapFile, Unshown } from "./types.js";

/**
 * An item with no line of code (a production build, no React, a page item that is no element's) and no text in the file:
 * what it shows of the file is not known. `lines` — every changed line it does not say waits; `file` — the file is credited
 * whole, as before; `hunk` — a hunk any item shows is shown whole, the other hunks wait. The default is `lines`.
 */
export type NoLine = "lines" | "file" | "hunk";
export const NO_LINE: NoLine = "lines";

/** What the keeper read of a credited file's lines (it parses; this leaf does not). */
export interface LineFacts {
  /** The changed lines that run something (comments and types aside); null — not read (not JS or TS): every line with text. */
  runs: readonly number[] | null;
  /** The lines of the function that starts at, or holds, `line` and is named `name` — the component of an element; null — none. */
  bodyOf(line: number, name: string): readonly [number, number] | null;
  /** The address parameter the lines read, through the function's callers too («page» of `req.query.page`); null — none. */
  paramOf(lines: readonly number[]): string | null;
  /** What the review's screen cannot prove of the lines (beyond.ts); null — nothing known. Absent — not read. */
  beyondOf?(lines: readonly number[]): Beyond | null;
}

/**
 * A line that shows nothing by itself: blank, a comment of JS, CSS, HTML or a template, a closing bracket or tag of a template
 * (`<% }) %>`, `</select>`) — its block is told by its first line — or an import, which shows through the lines that use it.
 */
const NOT_CODE =
  /^(?:$|\/\/|\/\*|\*|<!--|-->|\{#|<%#|#\s|[})\]]+[;,]?$|<\/[\w.-]+>$|<%-?\s*[})\]]+\)?;?\s*-?%>$)|^(?:import\b|export\s+(?:\*|\{[^}]*\})\s+from\b)/;

/** A JSX file with a changed component in it: what an element of the page is drawn by. */
const drawsComponent = (f: Pick<MapFile, "path" | "hunks">): boolean =>
  /\.[jt]sx$/.test(f.path) && inComponent(f);

/** Page items: a page new on the branch, or rewritten past matching, is accepted as a whole — and its files with it. */
const isPageItem = (e: Entry) => e.kind === "new-page" || e.kind === "rewritten";

/**
 * The runs of changed lines of a credited file no item shows; empty — every changed line is shown (or nothing to show).
 * `credited` — the entries the map credited the file to (`MapFile.entries`).
 */
export function unshownOf(
  f: Pick<MapFile, "path" | "layer" | "hunks" | "addedLines" | "removedLines">,
  credited: readonly Entry[],
  facts: LineFacts,
  noLine: NoLine = NO_LINE,
): Unshown[] {
  if (!credited.length || credited.some(isPageItem)) return [];
  const added = byLine(f.addedLines);
  const removed = byLine(pairedRemoved(f));
  const hunks = f.hunks.map((h) => {
    const from = Math.max(1, h.start);
    return Array.from({ length: Math.max(1, h.lines) }, (_, i) => from + i);
  });
  const all = hunks.flat();
  const textsAt = (line: number) => [...(added.get(line) ?? []), ...(removed.get(line) ?? [])];
  // The diff keeps MAX_TEXT lines of a side: past them a line without text is not blank, it is not written down.
  const cut = [f.addedLines, f.removedLines].some((l) => (l?.length ?? 0) >= MAX_TEXT);
  const runs = facts.runs === null ? null : new Set(facts.runs);
  // A line counts when it runs something (as the keeper read it) and is no import; a file not read — by its text alone.
  const counts = (line: number) => {
    if (runs && !runs.has(line)) return false;
    const texts = textsAt(line);
    return texts.length ? texts.some((t) => !NOT_CODE.test(t)) : cut;
  };
  const shown = new Set<number>();
  let lineless = false;
  for (const e of credited) {
    // A text on several added lines (one string in two dictionaries), or several removed
    // ones, does not tell which of them the item came from — it shows none of them. An edited line, its text once on each side,
    // is shown as before.
    for (const w of textsOf(e).map(wholeWordRe)) {
      const on = (side: Map<number, string[]>) =>
        all.filter((line) => (side.get(line) ?? []).some((t) => w.test(t)));
      const plus = on(added);
      const minus = on(removed);
      if (plus.length > 1 || minus.length > 1) continue;
      for (const line of [...plus, ...minus]) shown.add(line);
    }
    const code = isElement(e) ? e.code : undefined;
    if (!code) {
      lineless = true;
      continue;
    }
    if (!servedFile([f], code.file)) continue;
    const [from, to] = facts.bodyOf(code.line, code.name) ?? [code.line, code.line];
    for (const line of all) if (line >= from && line <= to) shown.add(line);
  }
  // A component file a production build gives no line for: its item is named at this file, and the build's missing map is what
  // leaves the lines unlinked — «no item shows» would say what is not known. A module of functions stays judged by lines.
  if (lineless && (noLine === "file" || drawsComponent(f))) return [];
  const out: Unshown[] = [];
  for (const lines of hunks) {
    if (noLine === "hunk" && lines.some((l) => shown.has(l))) continue;
    let run: number[] = [];
    const flush = () => {
      if (run.length) out.push(unshownRun(run, added, removed, facts));
      run = [];
    };
    for (const line of lines) {
      if (counts(line) && !shown.has(line)) run.push(line);
      else flush();
    }
    flush();
  }
  return out;
}

/**
 * The map with each credited file's runs no item shows (`FileGroup.unshown`): a file its items showed (`seen`, no `by`), not one
 * judged through a data root or an answer's new shape (counting.ts `rootsOf` — the item there shows the edit). `factsOf` — the
 * keeper's reading of the file's lines.
 */
export function withUnshown(
  map: BranchMap,
  entries: readonly Entry[],
  factsOf: (f: MapFile) => LineFacts,
  noLine: NoLine = NO_LINE,
): BranchMap {
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  const files = map.files.map((f): MapFile => {
    if (f.at.group !== "seen" || f.at.by || f.roots?.length || f.adapts?.length) return f;
    const credited = f.entries.flatMap((u) => byUid.get(u) ?? []);
    // The keeper parses a file only when the rule can ask of it (`unshownOf`'s own first check).
    if (!credited.length || credited.some(isPageItem)) return f;
    const unshown = unshownOf(f, credited, factsOf(f), noLine);
    return unshown.length ? { ...f, at: { ...f.at, unshown } } : f;
  });
  return { ...map, files };
}

/**
 * A web file waits for a person's look by its place, not by its items: no compared page loaded it, it is linked to nothing,
 * its edit is behind an action or may not have run where its page opened, its page was compared in part (counting.ts
 * `fileWait` says the same).
 */
function waitsByPlace(at: MapFile["at"]): boolean {
  if (at.group === "unseen" || at.group === "unlinked") return true;
  // On a page compared in part — a real case: «Comparison did not see all of this page», «✓ Looked, accept».
  if ((at.group === "seen" || at.group === "behind-action") && at.inPart?.length)
    return !(at.group === "seen" && at.unshown?.length);
  if (at.group === "behind-action") return at.touches !== "nothing";
  return at.group === "seen" && !!at.place?.asks && !at.unshown?.length;
}

/**
 * The runs of a file's changed lines that run something and that the screen cannot prove (`LineFacts.beyondOf`) — of a web
 * file that waits by its place (a real PR: `setTimeout(() => patchLocation(…))` among «✓ Looked, accept»,
 * no word of it).
 */
export function beyondRunsOf(
  f: Pick<MapFile, "hunks" | "addedLines" | "removedLines">,
  facts: LineFacts,
): Unshown[] {
  if (!facts.beyondOf) return [];
  const added = byLine(f.addedLines);
  const removed = byLine(pairedRemoved(f));
  const runs = facts.runs === null ? null : new Set(facts.runs);
  const counts = (line: number) => {
    if (runs && !runs.has(line)) return false;
    return [...(added.get(line) ?? []), ...(removed.get(line) ?? [])].some(
      (t) => !NOT_CODE.test(t),
    );
  };
  const out: Unshown[] = [];
  for (const h of f.hunks) {
    const from = Math.max(1, h.start);
    let run: number[] = [];
    const flush = () => {
      const beyond = run.length ? facts.beyondOf?.(run) : null;
      if (beyond) out.push({ ...runOf(run, added, removed), beyond });
      run = [];
    };
    for (let line = from; line < from + Math.max(1, h.lines); line++) {
      if (counts(line)) run.push(line);
      else flush();
    }
    flush();
  }
  return out;
}

/** The map with each web file that waits by its place given its runs the screen cannot prove (`MapFile.beyond`). */
export function withBeyond(map: BranchMap, factsOf: (f: MapFile) => LineFacts): BranchMap {
  const files = map.files.map((f): MapFile => {
    if (f.layer !== "web" || !waitsByPlace(f.at)) return f;
    const beyond = beyondRunsOf(f, factsOf(f));
    return beyond.length ? { ...f, beyond } : f;
  });
  return { ...map, files };
}

function unshownRun(
  run: number[],
  added: Map<number, string[]>,
  removed: Map<number, string[]>,
  facts: LineFacts,
): Unshown {
  const param = facts.paramOf(run);
  const beyond = facts.beyondOf?.(run) ?? null;
  return {
    ...runOf(run, added, removed),
    ...(param ? { param } : {}),
    ...(beyond ? { beyond } : {}),
  };
}

/** One run of consecutive changed lines: where it stands and the texts removed and added in it (`unshownOf`, still-read.ts). */
export function runOf(
  run: readonly number[],
  added: Map<number, string[]>,
  removed: Map<number, string[]>,
): { line: number; end: number; minus: string[]; plus: string[] } {
  const line = run[0] ?? 0;
  return {
    line,
    end: run.at(-1) ?? line,
    minus: run.flatMap((l) => removed.get(l) ?? []),
    plus: run.flatMap((l) => added.get(l) ?? []),
  };
}

/**
 * `removedLines` numbered by the added line each one gave way to, for a row of lines that shows its own − next to its +:
 * the k-th removed line of a hunk stands at the hunk's k-th line, those past its last line at the last one; a hunk that
 * only removes keeps «the line it stood before». `removedLines` itself keeps one number per hunk — what its readers group by.
 */
export function pairedRemoved(f: Pick<MapFile, "hunks" | "removedLines">): MapFile["removedLines"] {
  if (!f.removedLines) return undefined;
  let at = Number.NaN;
  let k = 0;
  return f.removedLines.map((l) => {
    k = l.line === at ? k + 1 : 0;
    at = l.line;
    const lines = f.hunks.find((h) => h.lines > 0 && h.start === l.line)?.lines ?? 0;
    return lines ? { ...l, line: l.line + Math.min(k, lines - 1) } : l;
  });
}

/** The texts of changed lines by their line of the branch (a removed line — as `removedLines` or `pairedRemoved` numbers it). */
export function byLine(lines: ReadonlyArray<{ line: number; text: string }> | undefined) {
  const out = new Map<number, string[]>();
  for (const l of lines ?? []) out.set(l.line, [...(out.get(l.line) ?? []), l.text]);
  return out;
}
