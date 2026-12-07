// A server file is judged through the API items that point to it — but an answer that lost a field (`supplierName` → `supplier`)
// breaks a client that still reads it, and no item says so when no page of that client was compared (the desk says the supplier
// is not set). The lines of the server file that took the field out wait for the person as the lines no item shows do (unshown.ts,
// review/counting.ts `fileWait` «unshown»), with the reader named. Pure: the keeper looks for readers in the web code (service.ts).
import type { BackendEntry, Entry } from "../compare/list.js";
import type { StillRead } from "../review/types.js";
import { escapeRe, wholeWordRe } from "../text/regex.js";
import type { BranchMap, MapFile, Unshown } from "./types.js";
import { byLine, pairedRemoved, runOf } from "./unshown.js";

/**
 * The first file of the branch's web code that reads `field` and calls one of `endpoints` («GET /api/items/:id»); null — none.
 * A file of the server itself is no client.
 */
export type ReaderOf = (
  field: string,
  endpoints: readonly string[],
) => { file: string; line: number } | null;

/**
 * A line that reads `field` off a value: `item.supplierName`, `item?.supplierName`, `item["supplierName"]`, `const { supplierName }
 * = item` — not a type's own field (`supplierName: string | null;`) nor a word in a text.
 */
export function readsField(field: string): RegExp {
  const f = escapeRe(field);
  const end = "(?![\\w$])";
  return new RegExp(
    `(?:\\?\\.|(?<![.\\d])\\.)\\s*${f}${end}|\\[\\s*(['"\`])${f}\\1\\s*\\]|\\{[^}]*(?<![\\w$.])${f}${end}[^}]*\\}\\s*=(?!=)`,
  );
}

const lostOf = (e: Entry): e is BackendEntry & { lost: string[] } =>
  e.kind === "api-shape" && !!(e as BackendEntry).lost?.length;

/**
 * The map with each server file's runs of changed lines that took out a field a client still reads (`FileGroup.unshown` of a
 * `backend` file). `endpointsOf` — the endpoints the file defines («GET /api/items/:id»): the client may call another one of the
 * same file than the one the comparison saw (the desk asks `/api/items/:id`, the admin's pages asked `/api/items`).
 */
export function withStillRead(
  map: BranchMap,
  entries: readonly Entry[],
  readerOf: ReaderOf,
  endpointsOf: (path: string) => readonly string[],
): BranchMap {
  const byUid = new Map(entries.filter(lostOf).map((e) => [e.uid, e]));
  if (!byUid.size) return map;
  const files = map.files.map((f): MapFile => {
    if (f.at.group !== "backend" || f.layer !== "backend" || f.at.unshown) return f;
    const unshown = stillReadOf(
      f,
      f.backend.flatMap((u) => byUid.get(u) ?? []),
      readerOf,
      endpointsOf(f.path),
    );
    return unshown.length ? { ...f, at: { group: "backend", unshown } } : f;
  });
  return { ...map, files };
}

/** The runs of `f`'s changed lines whose removed text names a field an answer of `shapes` lost, which a client still reads. */
export function stillReadOf(
  f: Pick<MapFile, "path" | "hunks" | "addedLines" | "removedLines">,
  shapes: ReadonlyArray<BackendEntry & { lost: string[] }>,
  readerOf: ReaderOf,
  endpoints: readonly string[],
): Unshown[] {
  // Line of the branch → what a client still reads because of it (the first field found there).
  const removedAt = pairedRemoved(f) ?? [];
  const reads = new Map<number, StillRead>();
  const asked = new Map<string, { file: string; line: number } | null>();
  for (const e of shapes) {
    const at = `${e.method} ${e.path}`;
    for (const field of e.lost) {
      const word = wholeWordRe(field);
      const lines = removedAt.filter((l) => word.test(l.text)).map((l) => l.line);
      if (!lines.length) continue;
      if (!asked.has(field)) asked.set(field, readerOf(field, [...new Set([...endpoints, at])]));
      const reader = asked.get(field);
      if (!reader || reader.file === f.path) continue;
      for (const line of lines) if (!reads.has(line)) reads.set(line, { field, at, ...reader });
    }
  }
  if (!reads.size) return [];
  const added = byLine(f.addedLines);
  const removed = byLine(removedAt);
  const changed = [...new Set([...added.keys(), ...removed.keys()])].sort((a, b) => a - b);
  const out: Unshown[] = [];
  let run: number[] = [];
  const flush = () => {
    const hit = run.find((l) => reads.has(l));
    if (hit !== undefined) {
      out.push({ ...runOf(run, added, removed), reads: reads.get(hit) as StillRead });
    }
    run = [];
  };
  for (const line of changed) {
    if (run.length && line !== (run.at(-1) ?? 0) + 1) flush();
    run.push(line);
  }
  flush();
  return out;
}
